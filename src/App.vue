<template>
  <div class="app" @dragover.prevent @drop.prevent="onDropSj">
    <Toolbar
      :project-count="projectState.projects.length"
      @open="openSj"
      @open-demo="openDemo"
      @link-local="linkLocalData"
      @toggle-measure="toggleMeasure"
      @measure-clear="clearMeasure"
      @toggle-tree="showTree = !showTree"
      :measuring="measuring"
      :measure-summary="measureSummary"
    />

    <TabBar
      :projects="projectState.projects"
      :active-key="projectState.activeKey"
      @select="selectProject"
      @close="close"
    />

    <div class="body">
      <LayerTree
        v-show="showTree"
        :project="current"
        :unreachable="unreachable"
        :loaded="loadedPaths"
        @viewpoint="gotoViewPoint"
        @toggle-layer="toggleLayer"
      />
      <div class="viewport" ref="viewportRef"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { ESObjectsManager } from 'earthsdk3';
import { ESCesiumViewer } from 'earthsdk3-cesium';
import Toolbar from './components/Toolbar.vue';
import TabBar from './components/TabBar.vue';
import LayerTree from './components/LayerTree.vue';
import {
  projectState,
  importProjectFromText,
  closeProject,
  activeProject,
  addProject,
} from './core/projectStore';
import { createDemoProject } from './core/demoProject';
import {
  clearCreatedItems,
  loadProjectIntoScene,
  sceneObjectIdForLayer,
  type LoadResult,
} from './core/sceneBridge';
import { matchAssets, readJson } from './core/localData';
import { loadGeoTiff } from './core/geotiff';
import {
  toCameraPose,
  initialPoseOf,
  DEFAULT_POSE,
  type CameraPose,
} from './core/viewpoints';

/** 等一帧再执行，确保 viewer 已完成初始化 */
function afterNextFrame(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}
import { MeasureController } from './core/measure';
import { disableCesiumIon } from './core/cesiumIon';
import type { NormalizedProject } from './types/sj';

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

let createdItems: Parameters<typeof clearCreatedItems>[1] = [];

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

  // 暴露调试句柄：便于在控制台排查，也用于自动化验证相机位置
  (window as unknown as { __sinian?: unknown }).__sinian = {
    objm,
    measure,
    getCamera: () => readCamera(),
    gotoViewPoint,
  };
});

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
    viewer?.changeToRotatePoint?.(pose.position, pose.distance, 60, pose.heading, pose.pitch);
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
function applyProject(project: NormalizedProject | null) {
  clearCreatedItems(objm, createdItems);
  createdItems = [];
  unreachable.value = [];
  loadedPaths.value = [];
  measure.clear();
  measureSummary.value = '';
  current.value = project;

  if (!project) return;

  // 先应用视点再加载图层：避免影像异步加载把相机拽走
  const pose = initialPoseOf(project) ?? DEFAULT_POSE;
  afterNextFrame(() => applyPose(pose));

  const result = loadProjectIntoScene(objm, project, localData);
  unreachable.value = result.unreachable;
  loadedPaths.value = result.created;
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
    alert(
      `已关联 ${loaded} 个本地文件` +
        (problems.length ? `\n\n未加载：\n${problems.slice(0, 8).join('\n')}` : ''),
    );
  };
  input.click();
}

function selectProject(key: string) {
  projectState.activeKey = key;
}

function close(key: string) {
  closeProject(key);
}

function openSj() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.sj,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const project = importProjectFromText(text, file.name);
      console.info(`[SinianGIS-Web] 已导入 ${project.title}，图层 ${project.layers.length} 个`);
    } catch (e) {
      alert(`打开工程失败：${(e as Error).message}`);
    }
  };
  input.click();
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

/** 图层树里切换某个图层的显示/隐藏 */
function toggleLayer(path: string, visible: boolean): void {
  const obj = objm.getSceneObjectById(sceneObjectIdForLayer(path)) as
    | { show?: boolean }
    | undefined;
  if (obj) obj.show = visible;
}

/** 把 .sj 文件直接拖进窗口打开 */
async function onDropSj(e: DragEvent): Promise<void> {
  const files = Array.from(e.dataTransfer?.files ?? []);
  const file = files.find((f) => /\.sj$/i.test(f.name));
  if (!file) {
    if (files.length) alert('请拖入 SinianGIS 工程文件（.sj）');
    return;
  }
  try {
    const project = importProjectFromText(await file.text(), file.name);
    console.info(`[SinianGIS-Web] 已导入 ${project.title}，图层 ${project.layers.length} 个`);
  } catch (err) {
    alert(`打开工程失败：${(err as Error).message}`);
  }
}

watch(
  () => projectState.activeKey,
  () => applyProject(activeProject()),
);

onBeforeUnmount(() => {
  measure.dispose();
  clearCreatedItems(objm, createdItems);
});
</script>

<style scoped>
.app { display: flex; flex-direction: column; height: 100%; }
.body { display: flex; flex: 1 1 auto; min-height: 0; }
.viewport { flex: 1 1 auto; min-width: 0; position: relative; }
</style>
