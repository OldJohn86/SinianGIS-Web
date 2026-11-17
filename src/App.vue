<template>
  <div class="app">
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
  type LoadResult,
} from './core/sceneBridge';
import { matchAssets, readJson } from './core/localData';
import { MeasureController } from './core/measure';
import { disableCesiumIon } from './core/cesiumIon';
import type { NormalizedProject } from './types/sj';

const viewportRef = ref<HTMLDivElement>();
const showTree = ref(true);
const unreachable = ref<LoadResult['unreachable']>([]);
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
});

/** 本地已解析的 GeoJSON：工程路径 -> 对象 */
const localData = new Map<string, unknown>();

/** 加载工程到场景；切换工程时先清掉上一个工程创建的图层 */
function applyProject(project: NormalizedProject | null) {
  clearCreatedItems(objm, createdItems);
  createdItems = [];
  unreachable.value = [];
  measure.clear();
  measureSummary.value = '';
  current.value = project;

  if (!project) return;
  const result = loadProjectIntoScene(objm, project, localData);
  unreachable.value = result.unreachable;
  console.info(
    `[SinianGIS-Web] 工程「${project.title}」: 已加载 ${result.created.length} 个图层, ` +
      `${result.unreachable.length} 个不可用（本地路径或浏览器不支持的类型）`,
  );
}

/**
 * 让用户选一个本地目录，按文件名匹配工程里的本地路径。
 * 只有 GeoJSON 能被浏览器直接解析；其他类型会在图层树标注原因。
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
          localData.set(a.originalPath, await readJson(a.file));
          loaded++;
        } catch (e) {
          problems.push(`${a.originalPath}: 解析失败 ${(e as Error).message}`);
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
