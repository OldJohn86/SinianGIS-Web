<template>
  <div class="app" @dragover.prevent @drop.prevent="onDropSj">
    <Toolbar
      :project-count="projectState.projects.length"
      @open="openSj"
      @open-demo="openDemo"
      @link-local="linkLocalData"
      @save-sj="saveSj"
      @save-viewpoint="saveViewPoint"
      @toggle-measure="toggleMeasure"
      @measure-undo="undoMeasurePoint"
      @measure-clear="clearMeasure"
      @toggle-tree="showTree = !showTree"
      :measuring="measuring"
      :measure-summary="measureSummary"
      :measure-mode="measureMode"
      :measure-unit="measureUnit"
      :measure-exportable="measureHasResult"
      :measure-point-count="measurePointCount"
      @measure-mode="setMeasureMode"
      @measure-unit="setMeasureUnit"
      @measure-export="exportMeasurement"
      @measure-export-csv="exportMeasurementCsv"
      @measure-export-kml="exportMeasurementKml"
      :measure-ground="measureGround"
      :measure-ground-disabled="!measuring || !terrainAvailable"
      @measure-ground="toggleMeasureGround"
      :basemap="basemapId"
      :basemap-disabled="!viewerReady"
      :terrain="terrainEnabled"
      :terrain-disabled="!viewerReady"
      :ion-token-saved="ionTokenSaved"
      :recent-titles="recentTitles"
      @basemap="applyBasemap"
      @toggle-terrain="toggleTerrain"
      @manage-ion-token="manageIonToken"
      @open-recent="openRecent"
    />

    <TabBar
      :projects="projectState.projects"
      :active-key="projectState.activeKey"
      @select="selectProject"
      @close="close"
      @rename="renameProjectTab"
    />

    <div class="body">
      <LayerTree
        v-show="showTree"
        :project="current"
        :unreachable="unreachable"
        :loaded="loadedPaths"
        :selected-path="selectedPath"
        @viewpoint="gotoViewPoint"
        @toggle-layer="toggleLayer"
        @locate="locateLayer"
        @locate-group="locateGroup"
        @select-layer="selectLayer"
        @rename-viewpoint="renameViewPoint"
        @delete-viewpoint="deleteViewPoint"
      >
        <StylePanel
          v-if="selectedStyle && selectedPath"
          :path="selectedPath"
          :style="selectedStyle"
          :fields="selectedLabelFields"
          @change="applyStyle"
        />
        <ImageryStylePanel
          v-else-if="selectedImageryStyle && selectedPath"
          :path="selectedPath"
          :style="selectedImageryStyle"
          @change="applyImageryStyle"
        />
      </LayerTree>
      <div class="viewport" ref="viewportRef"></div>
    </div>

    <StatusBar :cursor="cursorInfo" :project-count="projectState.projects.length" />

    <ConfirmDialog
      :open="closeDialogKey !== null"
      title="关闭工程"
      :message="closeDialogMessage"
      show-suppress
      @confirm="confirmClose"
      @cancel="cancelClose"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue';
import { ESObjectsManager } from 'earthsdk3';
import { ESCesiumViewer } from 'earthsdk3-cesium';
import Toolbar from './components/Toolbar.vue';
import TabBar from './components/TabBar.vue';
import LayerTree from './components/LayerTree.vue';
import StatusBar from './components/StatusBar.vue';
import StylePanel from './components/StylePanel.vue';
import ImageryStylePanel from './components/ImageryStylePanel.vue';
import ConfirmDialog from './components/ConfirmDialog.vue';
import {
  projectState,
  importProjectFromText,
  closeProject,
  activeProject,
  addProject,
  renameProject,
  persistProjects,
  serializeProject,
} from './core/projectStore';
import { createDemoProject } from './core/demoProject';
import { basemapById, type BasemapId } from './core/basemaps';
import { hasUsableTerrain } from './core/terrain';
import {
  createIonTerrainProvider,
  getIonToken,
  saveIonToken,
} from './core/ionTerrain';
import {
  fileNameFromUrl,
  findSharedProject,
  parseShareParams,
} from './core/share';
import { browserStorage } from './core/persist';
import {
  addRecent,
  loadRecent,
  renameRecent,
  saveRecent,
  type RecentEntry,
} from './core/recent';
import { setConfirmClose, shouldConfirmClose } from './core/preferences';
import {
  clamp01,
  fillAlpha,
  labelFieldsOfGeoJson,
  makeColor,
  parseProjectStyles,
  rgbToHex,
  writeProjectStyles,
  type ImageryStyle,
  type ProjectStyles,
  type VectorStyle,
} from './core/style';
import {
  clearCreatedItems,
  loadProjectIntoScene,
  sceneObjectIdForLayer,
  type LoadResult,
} from './core/sceneBridge';
import {
  IMG_CONVERT_COMMAND,
  matchAssets,
  readJson,
  remoteVectorKind,
} from './core/localData';
import { fetchRemoteVector } from './core/remoteVector';
import { loadGeoTiff } from './core/geotiff';
import { loadShapefile } from './core/shapefile';
import { loadKml } from './core/kml';
import { loadKmz } from './core/kmz';
import { loadDxf } from './core/dxf';
import {
  bboxOfGeoJson,
  expandBBox,
  pickCursor,
  unionBBox,
  type CursorInfo,
  type GeoBBox,
} from './core/geo';
import {
  toCameraPose,
  makeViewPoint,
  initialPoseOf,
  DEFAULT_POSE,
  type CameraPose,
} from './core/viewpoints';

/** 等一帧再执行，确保 viewer 已完成初始化 */
function afterNextFrame(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}
import {
  MeasureController,
  type MeasureMode,
  type MeasureUnit,
} from './core/measure';
import { disableCesiumIon } from './core/cesiumIon';
import {
  sanitizeTitle,
  writeViewPoints,
  type NormalizedProject,
} from './types/sj';

const viewportRef = ref<HTMLDivElement>();
const showTree = ref(true);
const unreachable = ref<LoadResult['unreachable']>([]);
/** 已成功创建到场景里的图层路径（图层树据此启用显隐开关） */
const loadedPaths = ref<string[]>([]);
const current = shallowRef<NormalizedProject | null>(null);

// 必须把 Cesium 的 Viewer 实现类传给管理器，否则 createCesiumViewer 会报
// "没有找到类型为 ESCesiumViewer 的 Viewer 构造器"
const objm = new ESObjectsManager(ESCesiumViewer);
const measure = new MeasureController(objm);
const measuring = ref(false);
const measureSummary = ref('');
/** 是否有可导出的测量结果 */
const measureHasResult = computed(() => measureSummary.value !== '');
/** 已布点数（撤销按钮状态） */
const measurePointCount = ref(0);
/** 测量类型：距离 / 面积 */
const measureMode = ref<MeasureMode>('distance');
/** 测量显示单位 */
const measureUnit = ref<MeasureUnit>('auto');
/** 测量线是否贴地 */
const measureGround = ref(false);
/** 是否存在非椭球地形（没有地形时贴地测量会触发 Cesium DeveloperError） */
const terrainAvailable = ref(false);
/** 光标下的经纬度/高程（状态栏显示） */
const cursorInfo = ref<CursorInfo | null>(null);
/** 在线底图（独立于工程图层） */
const basemapId = ref<BasemapId>('none');
const viewerReady = ref(false);
const prefStorage = browserStorage();
/** 是否启用 Cesium World Terrain */
const terrainEnabled = ref(false);
/** 是否已保存 ion token（仅用于工具栏提示） */
const ionTokenSaved = ref(!!getIonToken(prefStorage));
/** 最近关闭的工程（独立于打开中的标签页） */
const recentStorage = browserStorage();
const recentProjects = ref<RecentEntry[]>(loadRecent(recentStorage));
const recentTitles = computed(() => recentProjects.value.map((e) => e.title));
/** 关闭确认对话框：非 null 表示正在确认该工程 */
const closeDialogKey = ref<string | null>(null);
const closeDialogMessage = computed(() => {
  const project = projectState.projects.find((p) => p.key === closeDialogKey.value);
  return project
    ? `确定关闭「${project.title}」吗？工程会保留在「最近工程」中，可重新打开；本地文件需重新关联。`
    : '';
});
let basemapItem: unknown = null;
/** 分享链接 `?sj=<url>`（非法/无则为 null） */
const sharedUrl = parseShareParams(window.location.search, window.location.href).sjUrl;
/** 当前选中的图层及其矢量样式（图层树底部面板） */
const selectedPath = ref<string | null>(null);
const selectedStyle = ref<VectorStyle | null>(null);
/** 选中影像图层时的透明度样式 */
const selectedImageryStyle = ref<ImageryStyle | null>(null);
/** 当前选中图层的可用属性字段（标注下拉） */
const selectedLabelFields = ref<string[]>([]);
/** 当前工程的图层样式（对应 .sj 扩展字段 WebStyles） */
const projectStyles: ProjectStyles = {};

let createdItems: Parameters<typeof clearCreatedItems>[1] = [];
/** 工程加载代次：切换工程时让未完成的在线矢量请求失效 */
let projectLoadGeneration = 0;

// 创建 Cesium 视口（EarthSDK3 官方用法），并把测量交互挂到容器上
queueMicrotask(async () => {
  if (!viewportRef.value) return;

  // EarthSDK3 包里硬编码的 Cesium ion token 已过期（会持续 401）。
  // 我们的影像全部来自自己的在线源，用不到 ion 资产，清空 token 避免该请求。
  disableCesiumIon();

  objm.createCesiumViewer(viewportRef.value);
  measure.attach(viewportRef.value);
  measure.onChange = (text) => {
    measureSummary.value = text;
  };
  measure.onPointsChange = (count) => {
    measurePointCount.value = count;
  };
  viewportRef.value.addEventListener('pointermove', onPointerMove);
  viewportRef.value.addEventListener('pointerleave', onPointerLeave);

  // 暴露调试句柄：便于在控制台排查，也用于自动化验证相机位置
  (window as unknown as { __sinian?: unknown }).__sinian = {
    objm,
    measure,
    getCamera: () => readCamera(),
    gotoViewPoint,
  };

  // 刷新后恢复上次打开的工程。activeKey 在模块加载时已由 localStorage 恢复，
  // 但 Vue 的 watch 不监听初始值，所以这里显式应用一次。
  // createCesiumViewer 之后 activeViewer 可能还没就绪，轮询等待后再应用。
  waitViewerReady();
  applyRestoredProject();
  importSharedProject();
});

/** 打开分享链接里的在线工程；同一 URL 不会重复导入 */
function importSharedProject(attempt = 0): void {
  if (!sharedUrl) return;
  const existing = findSharedProject(projectState.projects, sharedUrl);
  if (existing) {
    if (projectState.activeKey !== existing.key) projectState.activeKey = existing.key;
    return;
  }
  if (!viewerReady.value) {
    if (attempt < 50) setTimeout(() => importSharedProject(attempt + 1), 100);
    return;
  }
  fetch(sharedUrl, { credentials: 'omit' })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    })
    .then((text) => {
      const project = importProjectChecked(text, fileNameFromUrl(sharedUrl));
      (project.raw as { SourceUrl?: string }).SourceUrl = sharedUrl;
      persistProjects();
      console.info(`[SinianGIS-Web] 已从分享链接加载 ${sharedUrl}`);
    })
    .catch((e: Error) => {
      console.warn('[share] 加载分享工程失败', e);
      alert(`分享链接打开失败：${e.message}`);
    });
}

/** 等待内部 Cesium Viewer 就绪（底图下拉据此启用） */
function waitViewerReady(attempt = 0): void {
  const av = (objm as unknown as { activeViewer?: { viewer?: { scene?: unknown } } })
    .activeViewer;
  if (av?.viewer?.scene) {
    viewerReady.value = true;
    refreshTerrainAvailability();
    return;
  }
  if (attempt < 50) setTimeout(() => waitViewerReady(attempt + 1), 100);
}

/**
 * 是否有可用于贴地测量的地形。
 *
 * 没有地形时 EarthSDK 的贴地测量会调用
 * sampleTerrainMostDetailed(EllipsoidTerrainProvider)，Cesium 会抛
 * DeveloperError；所以这里检测并禁用贴地开关。
 */
function refreshTerrainAvailability(): void {
  try {
    const viewer = (objm as unknown as { activeViewer?: { viewer?: any } })
      .activeViewer?.viewer;
    const Cesium = (window as unknown as { Cesium?: any }).Cesium;
    if (!viewer || !Cesium) {
      terrainAvailable.value = false;
      return;
    }
    const provider = viewer.terrainProvider ?? viewer.scene?.globe?.terrainProvider;
    terrainAvailable.value = hasUsableTerrain(provider, Cesium.EllipsoidTerrainProvider);
  } catch {
    terrainAvailable.value = false;
  }
}

/**
 * 切换 Cesium World Terrain（需要用户自己的 ion token）。
 *
 * 与 ArcGIS 高程服务不同，CesiumTerrainProvider 提供 availability，
 * 因此贴地测量可以使用 sampleTerrainMostDetailed。
 */
function toggleTerrain(on: boolean): void {
  const viewer = (objm as unknown as { activeViewer?: { viewer?: any } })
    .activeViewer?.viewer;
  const Cesium = (window as unknown as { Cesium?: any }).Cesium;
  if (!viewer || !Cesium) return;

  if (!on) {
    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    terrainEnabled.value = false;
    refreshTerrainAvailability();
    return;
  }

  let token = getIonToken(prefStorage);
  if (!token) {
    const input = (prompt(
      '输入 Cesium ion Access Token（用于加载 Cesium World Terrain；' +
        '可在 cesium.com/ion 免费创建）',
    ) ?? '').trim();
    if (!input) return;
    token = input;
  }

  createIonTerrainProvider(Cesium, token)
    .then((provider) => {
      viewer.terrainProvider = provider;
      saveIonToken(prefStorage, token!);
      ionTokenSaved.value = true;
      terrainEnabled.value = true;
      setTimeout(refreshTerrainAvailability, 500);
      setTimeout(refreshTerrainAvailability, 1500);
    })
    .catch((e: unknown) => {
      console.warn('[terrain] Cesium World Terrain 加载失败', e);
      terrainEnabled.value = false;
      refreshTerrainAvailability();
      const message = e instanceof Error ? e.message : String(e ?? '');
      alert(`地形加载失败（token 无效或无网络？）：${message || '未知错误'}`);
    });
}

/** 查看/更换/清除 Cesium ion Token */
function manageIonToken(): void {
  const current = getIonToken(prefStorage) ?? '';
  const input = prompt(
    'Cesium ion Token：输入新值并确定 = 保存，留空并确定 = 清除',
    current,
  );
  if (input === null) return;
  const value = input.trim();
  saveIonToken(prefStorage, value);
  ionTokenSaved.value = !!value;
  // 地形正在使用旧 token 时，按新 token 重新加载
  if (terrainEnabled.value) {
    toggleTerrain(false);
    if (value) setTimeout(() => toggleTerrain(true), 150);
  }
}

/** 切换在线底图；底图独立于工程图层，切换工程不会销毁 */
function applyBasemap(id: string): void {
  const def = basemapById(id);
  basemapId.value = def.id;
  clearBasemap();
  if (!def.url) return;
  try {
    basemapItem = objm.sceneTree.createSceneObjectTreeItemFromJson({
      id: 'basemap-layer',
      name: `底图：${def.label}`,
      type: 'ESImageryLayer',
      url: def.url,
      rectangle: [-180, -90, 180, 90],
      show: true,
    });
  } catch (e) {
    console.warn('[basemap] 创建底图失败', def.id, e);
  }
}

function clearBasemap(): void {
  if (!basemapItem) return;
  try {
    objm.sceneTree.destroySceneObjectTreeItem(
      basemapItem as Parameters<typeof objm.sceneTree.destroySceneObjectTreeItem>[0],
    );
  } catch (e) {
    console.warn('[basemap] 销毁底图失败', e);
  }
  basemapItem = null;
}

/** 把刷新前打开的工程/视点恢复到场景；等待 viewer 就绪，最多约 5 秒 */
function applyRestoredProject(attempt = 0): void {
  const project = activeProject();
  if (!project) return;
  const av = (objm as unknown as {
    activeViewer?: { viewer?: { scene?: unknown } };
  }).activeViewer;
  // 只判断 activeViewer 不够：刷新时包装对象已存在，但内部 Cesium Viewer
  // 还没创建，changeToRotatePoint 会抛 "viewer is undefined!" 并静默失效。
  if (!av?.viewer?.scene) {
    if (attempt < 50) setTimeout(() => applyRestoredProject(attempt + 1), 100);
    return;
  }
  applyProject(project);
}

/** 光标移动节流：一个动画帧最多拾取一次 */
let cursorRaf = 0;

function onPointerMove(e: PointerEvent): void {
  if (cursorRaf) return;
  // 事件坐标要立刻取出，等 rAF 时再用就不可靠了
  const clientX = e.clientX;
  const clientY = e.clientY;
  cursorRaf = requestAnimationFrame(() => {
    cursorRaf = 0;
    const el = viewportRef.value;
    const viewer = (objm as unknown as { activeViewer?: { viewer?: unknown } }).activeViewer?.viewer;
    const Cesium = (window as unknown as { Cesium?: unknown }).Cesium;
    if (!el || !viewer || !Cesium) return;
    const rect = el.getBoundingClientRect();
    cursorInfo.value = pickCursor(
      viewer, Cesium, clientX - rect.left, clientY - rect.top,
    );
  });
}

function onPointerLeave(): void {
  cursorInfo.value = null;
}

/** 矢量场景对象上会用到的属性（EarthSDK 运行时类型） */
interface VectorSceneObject {
  strokeColor?: unknown;
  strokeWidth?: unknown;
  fillColor?: unknown;
  url?: unknown;
  features?: unknown;
  textProperty?: unknown;
  textShow?: unknown;
  textFontSize?: unknown;
}

/** 从场景对象读取当前矢量样式 */
function styleFromObject(obj: VectorSceneObject): VectorStyle {
  const sc = Array.isArray(obj.strokeColor) ? (obj.strokeColor as number[]) : [1, 0, 0, 1];
  const fc = Array.isArray(obj.fillColor) ? (obj.fillColor as number[]) : sc;
  const style: VectorStyle = {
    strokeHex: rgbToHex([sc[0] ?? 1, sc[1] ?? 0, sc[2] ?? 0]),
    strokeWidth: typeof obj.strokeWidth === 'number' ? obj.strokeWidth : 2,
    fillHex: rgbToHex([fc[0] ?? 1, fc[1] ?? 0, fc[2] ?? 0]),
    alpha: clamp01(typeof sc[3] === 'number' ? sc[3] : 1),
  };
  if (typeof obj.textProperty === 'string' && obj.textProperty) {
    style.labelField = obj.textProperty;
  }
  if (typeof obj.textFontSize === 'number') style.labelSize = obj.textFontSize;
  return style;
}

/** 取 GeoJSON 属性字段（本地对象直接读 url，在线图层尝试 features） */
function labelFieldsOf(obj: VectorSceneObject): string[] {
  try {
    const source = obj.url && typeof obj.url === 'object' ? obj.url : obj.features;
    return labelFieldsOfGeoJson(source);
  } catch {
    return [];
  }
}

/** 单击图层：矢量显示样式面板，影像显示透明度面板 */
function selectLayer(path: string): void {
  selectedPath.value = path;
  selectedStyle.value = null;
  selectedImageryStyle.value = null;
  selectedLabelFields.value = [];

  const layer = current.value?.layers.find((l) => l.path === path);
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | (VectorSceneObject & { opacity?: unknown })
    | undefined;
  if (!obj || !layer) return;

  if (layer.kind === 'vector') {
    selectedLabelFields.value = labelFieldsOf(obj);
    // 优先使用工程里保存的样式，避免面板显示的是图层默认色
    const stored = projectStyles[path];
    selectedStyle.value = stored && 'strokeHex' in stored
      ? stored
      : styleFromObject(obj);
    return;
  }

  // 影像/地形（本地 GeoTIFF 地形会渲染成 ESImageryLayer）
  if ((layer.kind === 'image' || layer.kind === 'terrain')
    && typeof obj.opacity === 'number') {
    const stored = projectStyles[path];
    selectedImageryStyle.value = stored && 'opacity' in stored
      ? stored
      : { opacity: clamp01(obj.opacity) };
  }
}

/** 把样式写入场景对象（不负责保存） */
function applyStyleToPath(path: string, style: VectorStyle): void {
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | VectorSceneObject
    | undefined;
  if (!obj) return;
  try {
    obj.strokeColor = makeColor(style.strokeHex, style.alpha);
    obj.strokeWidth = style.strokeWidth;
    obj.fillColor = makeColor(style.fillHex, fillAlpha(style.alpha));
    obj.textProperty = style.labelField ?? '';
    obj.textShow = !!style.labelField;
    obj.textFontSize = style.labelSize ?? 14;
  } catch (e) {
    console.warn('[style] 应用样式失败', path, e);
  }
}

/** 把透明度写入影像图层（不负责保存） */
function applyImageryStyleToPath(path: string, style: ImageryStyle): void {
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | { opacity?: unknown }
    | undefined;
  if (!obj) return;
  try {
    obj.opacity = clamp01(style.opacity);
  } catch (e) {
    console.warn('[style] 应用影像透明度失败', path, e);
  }
}

/** 影像透明度修改：写场景对象、工程 JSON 与本地存储 */
function applyImageryStyle(style: ImageryStyle): void {
  const normalized = { opacity: clamp01(style.opacity) };
  selectedImageryStyle.value = normalized;
  const path = selectedPath.value;
  if (!path) return;
  projectStyles[path] = normalized;
  applyImageryStyleToPath(path, normalized);

  const project = current.value;
  if (project) {
    writeProjectStyles(project.raw, projectStyles);
    persistProjects();
  }
}

/** 把样式面板的修改应用到 ESGeoJson，并写回工程/本地存储 */
function applyStyle(style: VectorStyle): void {
  selectedStyle.value = style;
  const path = selectedPath.value;
  if (!path) return;
  projectStyles[path] = style;
  applyStyleToPath(path, style);

  const project = current.value;
  if (project) {
    writeProjectStyles(project.raw, projectStyles);
    persistProjects();
  }
}

/** 双击图层：把相机飞到该图层范围 */
interface LocateObject {
  url?: unknown;
  features?: unknown;
  rectangle?: unknown;
  options?: { imageryProvider?: { rectangle?: unknown } };
  flyTo?: (duration?: number) => void;
}

/** 计算一个图层对象的经纬度范围（GeoJSON / rectangle / 影像 provider） */
function bboxOfObject(obj: LocateObject | undefined): GeoBBox | null {
  if (!obj) return null;
  if (obj.url && typeof obj.url === 'object') {
    const b = bboxOfGeoJson(obj.url);
    if (b) return b;
  }
  if (obj.features) {
    try {
      const b = bboxOfGeoJson(obj.features);
      if (b) return b;
    } catch {
      /* ignore */
    }
  }
  if (Array.isArray(obj.rectangle) && obj.rectangle.length === 4
    && obj.rectangle.every((v) => isFinite(v))) {
    return [obj.rectangle[0], obj.rectangle[1], obj.rectangle[2], obj.rectangle[3]] as GeoBBox;
  }
  const rad = obj.options?.imageryProvider?.rectangle;
  if (Array.isArray(rad) && rad.length === 4 && rad.every((v) => isFinite(v))) {
    return rad.map((v) => (v * 180) / Math.PI) as GeoBBox;
  }
  return null;
}

/** 飞到经纬度范围；成功返回 true */
function flyToBBox(bbox: GeoBBox): boolean {
  const av = (objm as unknown as {
    activeViewer?: { changeToMap?: () => void; viewer?: { camera?: any } };
  }).activeViewer;
  const Cesium = (window as unknown as { Cesium?: any }).Cesium;
  try {
    // 应用视点后 EarthSDK 处于 RotatePoint 模式，它会每帧重设相机，
    // 导致 camera.flyTo 无效；先切回 Map 模式（相机位置保持不变）。
    av?.changeToMap?.();
    const camera = av?.viewer?.camera;
    if (camera && Cesium?.Rectangle) {
      const b = expandBBox(bbox);
      camera.flyTo({
        destination: Cesium.Rectangle.fromDegrees(b[0], b[1], b[2], b[3]),
        duration: 1.2,
      });
      return true;
    }
  } catch (e) {
    console.warn('[locate] 飞行失败', e);
  }
  return false;
}

function locateLayer(path: string): void {
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | LocateObject
    | undefined;
  const bbox = bboxOfObject(obj);
  if (bbox && flyToBBox(bbox)) return;
  try {
    (objm as unknown as { activeViewer?: { changeToMap?: () => void } })
      .activeViewer?.changeToMap?.();
    obj?.flyTo?.(1.2);
  } catch (e) {
    console.warn('[locate] 图层定位失败', path, e);
  }
}

/** 定位某一类型的全部已加载图层（合并包围盒） */
function locateGroup(paths: string[]): void {
  const boxes: GeoBBox[] = [];
  for (const path of paths) {
    const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
      | LocateObject
      | undefined;
    const bbox = bboxOfObject(obj);
    if (bbox) boxes.push(bbox);
  }
  const union = unionBBox(boxes);
  if (union) {
    flyToBBox(union);
  } else {
    console.warn('[locate] 本组图层没有可用范围', paths);
  }
}

/** 读取当前相机（经纬度/高度/俯仰/视距）；不可用时返回 null */
function readCamera(): {
  lon: number; lat: number; height: number; pitch?: number;
} | null {
  try {
    const v = (objm as unknown as {
      activeViewer?: { viewer?: any };
    }).activeViewer?.viewer;
    if (!v) return null;
    const c = v.camera;
    const Cesium = (window as unknown as { Cesium?: any }).Cesium;
    if (!c || !Cesium) return null;
    const carto = c.positionCartographic;
    return {
      lon: (carto.longitude * 180) / Math.PI,
      lat: (carto.latitude * 180) / Math.PI,
      height: carto.height,
      pitch: c.pitch !== undefined ? (c.pitch * 180) / Math.PI : undefined,
    };
  } catch {
    return null;
  }
}

/** 本地已解析的 GeoJSON：工程路径 -> 对象 */
const localData = new Map<string, unknown>();

/**
 * 视点应用后的 orbitPeriod（秒）。
 *
 * EarthSDK3 的 changeToRotatePoint 会按该周期持续自动环绕；而 .sj 的视点
 * 是静态视角，传 60 会让相机在打开工程后慢慢转走。取极大值以冻结环绕。
 */
const STATIC_ORBIT_PERIOD = 1e9;

/** 把相机飞到指定视点（对齐 SinianGIS 的 Viewpoint 语义） */
function applyPose(pose: CameraPose | null) {
  if (!pose) return;
  const viewer = (objm as unknown as {
    activeViewer?: {
      changeToRotatePoint?: (
        pos: [number, number, number], distance?: number,
        orbitPeriod?: number, heading?: number, pitch?: number,
      ) => void;
    };
  }).activeViewer;
  try {
    viewer?.changeToRotatePoint?.(
      pose.position, pose.distance, STATIC_ORBIT_PERIOD, pose.heading, pose.pitch,
    );
  } catch (e) {
    console.warn('[viewpoint] 应用视点失败', e);
  }
}

/** 点击图层树里的视点 */
function gotoViewPoint(name: string) {
  const project = current.value;
  if (!project) return;
  const vp = project.viewPoints.find((v) => v.name === name);
  const pose = vp ? toCameraPose(vp) : null;
  if (pose) applyPose(pose);
}

/** 加载工程到场景；切换工程时先清掉上一个工程创建的图层 */
async function applyProject(project: NormalizedProject | null): Promise<void> {
  const generation = ++projectLoadGeneration;
  clearCreatedItems(objm, createdItems);
  createdItems = [];
  unreachable.value = [];
  loadedPaths.value = [];
  selectedPath.value = null;
  selectedStyle.value = null;
  selectedImageryStyle.value = null;
  selectedLabelFields.value = [];
  for (const key of Object.keys(projectStyles)) delete projectStyles[key];
  measure.clear();
  measureSummary.value = '';
  current.value = project;

  if (!project) return;

  // 先应用视点再加载图层：避免影像异步加载把相机拽走
  const pose = initialPoseOf(project) ?? DEFAULT_POSE;
  afterNextFrame(() => applyPose(pose));

  Object.assign(projectStyles, parseProjectStyles(project.raw));

  // 在线 KML/KMZ：先 fetch 转成 GeoJSON 对象（ESGeoJson 不解析这两种格式）
  const remote = new Map<string, unknown>();
  const remotePaths = project.layers
    .filter((l) => l.kind === 'vector' && remoteVectorKind(l.path))
    .map((l) => l.path);
  if (remotePaths.length > 0) {
    await Promise.all(remotePaths.map(async (path) => {
      try {
        remote.set(path, await fetchRemoteVector(path));
      } catch (e) {
        console.warn(`[SinianGIS-Web] 在线矢量加载失败 ${path}:`, e);
      }
    }));
    // 期间切换了工程，放弃本次加载
    if (generation !== projectLoadGeneration) return;
  }
  const sceneData = new Map(localData);
  for (const [path, data] of remote) sceneData.set(path, data);
  const result = loadProjectIntoScene(objm, project, sceneData);
  unreachable.value = result.unreachable;
  loadedPaths.value = result.created;
  createdItems = result.items;
  // 恢复 .sj 里保存的图层样式（矢量样式 / 影像透明度）
  for (const path of result.created) {
    const stored = projectStyles[path];
    if (!stored) continue;
    if ('strokeHex' in stored) applyStyleToPath(path, stored);
    else applyImageryStyleToPath(path, stored);
  }
  // 地形图层创建后 provider 才会就绪，稍后再判断一次
  setTimeout(refreshTerrainAvailability, 800);
  console.info(
    `[SinianGIS-Web] 工程「${project.title}」: 已加载 ${result.created.length} 个图层, ` +
      `${result.unreachable.length} 个不可用（本地路径或浏览器不支持的类型）`,
  );
}

/**
 * 让用户选一个本地目录，按文件名匹配工程里的本地路径。
 * 支持 GeoJSON（矢量）与 GeoTIFF（单张影像）；其他类型在图层树标注原因。
 */
async function linkLocalData() {
  const project = current.value;
  if (!project) {
    alert('请先打开一个工程');
    return;
  }

  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  // 允许选择文件夹（Chromium 支持）
  input.setAttribute('webkitdirectory', '');
  input.onchange = async () => {
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;

    const localPaths = project.layers.filter((l) => !/^https?:\/\//i.test(l.path)).map((l) => l.path);
    const assets = matchAssets(localPaths, files);

    let loaded = 0;
    const problems: string[] = [];
    for (const a of assets) {
      if (a.status === 'ok' && a.file) {
        try {
          const ext = a.file.name.substring(a.file.name.lastIndexOf('.')).toLowerCase();
          if (ext === '.tif' || ext === '.tiff') {
            const gt = await loadGeoTiff(a.file);
            localData.set(a.originalPath, gt);
            console.info(
              `[GeoTIFF] ${a.file.name}: ${gt.originalWidth}×${gt.originalHeight} ` +
                `-> ${gt.width}×${gt.height}, bbox=${gt.bboxDegrees.join(',')}`,
            );
          } else if (ext === '.shp') {
            const geojson = await loadShapefile(files, a.file);
            localData.set(a.originalPath, geojson);
            console.info(`[Shapefile] ${a.file.name}: ${geojson.features.length} 个要素`);
          } else if (ext === '.kml') {
            const geojson = await loadKml(a.file);
            localData.set(a.originalPath, geojson);
            console.info(`[KML] ${a.file.name}: ${geojson.features.length} 个要素`);
          } else if (ext === '.kmz') {
            const geojson = await loadKmz(a.file);
            localData.set(a.originalPath, geojson);
            console.info(`[KMZ] ${a.file.name}: ${geojson.features.length} 个要素`);
          } else if (ext === '.dxf') {
            const geojson = await loadDxf(a.file);
            localData.set(a.originalPath, geojson);
            console.info(`[DXF] ${a.file.name}: ${geojson.features.length} 个要素`);
          } else {
            localData.set(a.originalPath, await readJson(a.file));
          }
          loaded++;
        } catch (e) {
          problems.push(`${a.originalPath}: ${(e as Error).message}`);
        }
      } else {
        problems.push(`${a.originalPath}: ${a.reason}`);
      }
    }

    applyProject(project);
    const hasImg = project.layers.some((l) => /\.img$/i.test(l.path));
    alert(
      `已关联 ${loaded} 个本地文件` +
        (problems.length ? `\n\n未加载：\n${problems.slice(0, 8).join('\n')}` : '') +
        (hasImg
          ? `\n\nERDAS IMG 需先转换为 GeoTIFF（在有 GDAL 的环境执行）：\n${IMG_CONVERT_COMMAND}`
          : ''),
    );
  };
  input.click();
}

function selectProject(key: string) {
  projectState.activeKey = key;
}

function close(key: string) {
  if (!projectState.projects.some((p) => p.key === key)) return;
  if (shouldConfirmClose(prefStorage)) {
    closeDialogKey.value = key;
    return;
  }
  doClose(key);
}

/** 真正关闭：先记入最近工程，再移除标签页 */
function doClose(key: string): void {
  const project = projectState.projects.find((p) => p.key === key);
  if (project) {
    recentProjects.value = addRecent(recentProjects.value, project.title, project.raw);
    saveRecent(recentProjects.value, recentStorage);
  }
  closeProject(key);
}

function confirmClose(suppress: boolean): void {
  if (suppress) setConfirmClose(prefStorage, false);
  const key = closeDialogKey.value;
  closeDialogKey.value = null;
  if (key) doClose(key);
}

function cancelClose(): void {
  closeDialogKey.value = null;
}

/** 导入工程；有校验提示时告知用户，避免静默丢弃数据 */
function importProjectChecked(text: string, fileName: string): NormalizedProject {
  const project = importProjectFromText(text, fileName);
  if (project.warnings.length > 0) {
    console.warn(`[SinianGIS-Web] 工程「${project.title}」导入提示：`, project.warnings);
    alert(`工程已打开，但有以下提示：\n\n${project.warnings.slice(0, 8).join('\n')}`);
  }
  return project;
}

/** 从「最近工程」下拉重新打开 */
function openRecent(index: number): void {
  const entry = recentProjects.value[index];
  if (!entry) return;
  // 已打开同样的工程时直接切换过去
  const same = projectState.projects.find(
    (p) => p.title === entry.title && JSON.stringify(p.raw) === JSON.stringify(entry.raw),
  );
  if (same) {
    projectState.activeKey = same.key;
    return;
  }
  try {
    const project = importProjectChecked(JSON.stringify(entry.raw), `${entry.title}.sj`);
    renameProject(project.key, entry.title);
  } catch (e) {
    alert(`打开最近工程失败：${(e as Error).message}`);
  }
}

/** 标签页重命名（双击标题），同时同步最近工程里的标题 */
function renameProjectTab(key: string, title: string): void {
  if (!renameProject(key, title)) return;
  const project = projectState.projects.find((p) => p.key === key);
  if (project) {
    recentProjects.value = renameRecent(recentProjects.value, project.raw, project.title);
    saveRecent(recentProjects.value, recentStorage);
  }
  if (current.value?.key === key) triggerRef(current);
}

function openSj() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.sj,application/json';
  input.multiple = true;
  input.onchange = async () => {
    const files = Array.from(input.files ?? []);
    if (files.length > 0) await importSjFiles(files);
  };
  input.click();
}

/**
 * 批量导入 .sj：成功的逐个加入标签页，警告/失败合并成一次提示，
 * 避免多文件时连续弹窗。
 * @returns 成功导入的数量
 */
async function importSjFiles(files: File[]): Promise<number> {
  const sjFiles = files.filter((f) => /\.sj$/i.test(f.name));
  if (sjFiles.length === 0) {
    if (files.length > 0) alert('请选择 SinianGIS 工程文件（.sj）');
    return 0;
  }

  let imported = 0;
  const problems: string[] = [];
  for (const file of sjFiles) {
    try {
      const project = importProjectFromText(await file.text(), file.name);
      imported++;
      if (project.warnings.length > 0) {
        problems.push(`「${project.title}」：${project.warnings.slice(0, 4).join('；')}`);
      }
      console.info(`[SinianGIS-Web] 已导入 ${project.title}，图层 ${project.layers.length} 个`);
    } catch (e) {
      problems.push(`「${file.name}」：${(e as Error).message}`);
    }
  }

  if (problems.length > 0) {
    console.warn('[SinianGIS-Web] 工程导入提示：', problems);
    alert(`已导入 ${imported} 个工程，另有以下提示：\n\n${problems.slice(0, 8).join('\n')}`);
  }
  return imported;
}

function openDemo() {
  addProject(createDemoProject());
}

function toggleMeasure() {
  measuring.value = !measuring.value;
  measure.setEnabled(measuring.value);
  if (!measuring.value) measureSummary.value = '';
}

function clearMeasure() {
  measure.clear();
  measureSummary.value = '';
}

/** 撤销最后一个测量点 */
function undoMeasurePoint(): void {
  measure.undo();
}

/** 导出当前测量结果为 GeoJSON */
function exportMeasurement(): void {
  const geo = measure.toGeoJson();
  if (!geo) {
    alert('还没有可导出的测量结果');
    return;
  }
  const blob = new Blob([JSON.stringify(geo, null, 2)], {
    type: 'application/geo+json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `measure-${measureMode.value}.geojson`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 导出当前测量结果为 CSV 坐标表 */
function exportMeasurementCsv(): void {
  const csv = measure.toCsv();
  if (!csv) {
    alert('还没有可导出的测量结果');
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `measure-${measureMode.value}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 导出当前测量结果为 KML */
function exportMeasurementKml(): void {
  const kml = measure.toKml();
  if (!kml) {
    alert('还没有可导出的测量结果');
    return;
  }
  const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `measure-${measureMode.value}.kml`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 切换距离/面积测量（会清空当前测量结果并重置单位） */
function setMeasureMode(mode: MeasureMode): void {
  measure.setMode(mode);
  measureMode.value = mode;
  measureUnit.value = 'auto';
  measureSummary.value = '';
}

/** 切换测量显示单位（已有结果立即刷新） */
function setMeasureUnit(unit: MeasureUnit): void {
  measure.setUnit(unit);
  measureUnit.value = unit;
  measureSummary.value = measure.summary();
}

/** 测量线贴地开关（已有测量线立即生效；需要地形图层） */
function toggleMeasureGround(on: boolean): void {
  if (on && !terrainAvailable.value) {
    console.warn('[measure] 没有地形图层，无法启用贴地');
    return;
  }
  measureGround.value = on;
  measure.setGround(on);
}

/** 图层树里切换某个图层的显示/隐藏 */
function toggleLayer(path: string, visible: boolean): void {
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | { show?: boolean }
    | undefined;
  if (obj) obj.show = visible;
}

/** 把当前工程导出为 .sj 文件（保留原始字段结构） */
function saveSj(): void {
  const project = current.value;
  if (!project) {
    alert('请先打开一个工程');
    return;
  }
  const blob = new Blob([serializeProject(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.title || 'project'}.sj`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 把当前视角存为工程视点（.sj 的 ViewPoints 项）。
 *
 * osgEarth 视点的焦点是相机看向的地面点，不是相机位置：
 * 取屏幕中心与地球的交点作为 focalPoint，相机到它的距离作为 range。
 */
function saveViewPoint(): void {
  const project = current.value;
  if (!project) {
    alert('请先打开一个工程');
    return;
  }
  const viewer = (objm as unknown as { activeViewer?: { viewer?: any } }).activeViewer?.viewer;
  const Cesium = (window as unknown as { Cesium?: any }).Cesium;
  if (!viewer || !Cesium) {
    alert('地球尚未就绪，请稍后再试');
    return;
  }

  const cam = viewer.camera;
  const canvas = viewer.canvas;
  const center = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
  const target = cam.pickEllipsoid(center, viewer.scene.globe.ellipsoid);
  if (!target) {
    alert('当前视角没有对准地球，无法保存视点');
    return;
  }

  const carto = Cesium.Cartographic.fromCartesian(target);
  const range = Cesium.Cartesian3.distance(cam.positionWC, target);
  const defaultName = `视点 ${project.viewPoints.length + 1}`;
  const name = (prompt('视点名称', defaultName) ?? '').trim();
  if (!name) return;

  const vp = makeViewPoint(name, {
    position: [
      Cesium.Math.toDegrees(carto.longitude),
      Cesium.Math.toDegrees(carto.latitude),
      carto.height,
    ],
    distance: range,
    heading: Cesium.Math.toDegrees(cam.heading),
    pitch: Math.min(0, Cesium.Math.toDegrees(cam.pitch)),
  });
  if (!vp) {
    alert('相机参数无效，未保存视点');
    return;
  }

  project.viewPoints.push(vp);
  syncViewPoints(project);
  console.info(`[SinianGIS-Web] 已保存视点「${name}」:`, vp.vp);
}

/** 视点列表变更后写回 raw 并持久化（否则刷新/导出会丢失） */
function syncViewPoints(project: NormalizedProject): void {
  writeViewPoints(project.raw, project.viewPoints);
  persistProjects();
  if (current.value?.key === project.key) triggerRef(current);
}

/** 重命名视点 */
function renameViewPoint(index: number): void {
  const project = current.value;
  const vp = project?.viewPoints[index];
  if (!project || !vp) return;
  const name = sanitizeTitle(prompt('视点名称', vp.name) ?? '');
  if (!name) return;
  vp.name = name;
  syncViewPoints(project);
}

/** 删除视点 */
function deleteViewPoint(index: number): void {
  const project = current.value;
  if (!project || index < 0 || index >= project.viewPoints.length) return;
  project.viewPoints.splice(index, 1);
  syncViewPoints(project);
}

/** 把 .sj 文件直接拖进窗口打开 */
async function onDropSj(e: DragEvent): Promise<void> {
  const files = Array.from(e.dataTransfer?.files ?? []);
  await importSjFiles(files);
}

watch(
  () => projectState.activeKey,
  () => applyProject(activeProject()),
);

onBeforeUnmount(() => {
  viewportRef.value?.removeEventListener('pointermove', onPointerMove);
  viewportRef.value?.removeEventListener('pointerleave', onPointerLeave);
  if (cursorRaf) cancelAnimationFrame(cursorRaf);
  clearBasemap();
  measure.dispose();
  clearCreatedItems(objm, createdItems);
});
</script>

<style scoped>
.app { display: flex; flex-direction: column; height: 100%; }
.body { display: flex; flex: 1 1 auto; min-height: 0; }
.viewport { flex: 1 1 auto; min-width: 0; position: relative; }
</style>
