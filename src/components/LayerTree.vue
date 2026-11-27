<template>
  <aside class="tree">
    <div class="tree-title">
      图层
      <span class="muted" v-if="project">· {{ project.title }}</span>
    </div>
    <input v-model="query" class="search" placeholder="搜索图层 / 视点" />
    <div v-if="project" class="batch">
      <button :disabled="loaded.length === 0" @click="showAllLayers">全部显示</button>
      <button :disabled="loaded.length === 0" @click="hideAllLayers">全部隐藏</button>
      <button @click="toggleAllCollapsed">{{ allCollapsed ? '展开' : '折叠' }}</button>
    </div>

    <div v-if="!project" class="empty">打开一个 .sj 工程后在这里显示图层</div>

    <template v-else>
      <div
        v-for="group in groups"
        v-show="!query.trim() || group.layers.length > 0"
        :key="group.kind"
        class="group"
      >
        <div class="group-head" @click="toggleCollapse(group.kind)">
          <span class="caret">{{ group.collapsed ? '▸' : '▾' }}</span>
          <span>{{ group.label }}</span>
          <span class="count">{{ group.layers.length }}</span>
          <span
            v-if="loadedIn(group).length"
            class="eye"
            :title="allVisible(group) ? '隐藏本组图层' : '显示本组图层'"
            @click.stop="toggleGroup(group)"
          >{{ allVisible(group) ? '◉' : '◌' }}</span>
          <span
            v-if="loadedIn(group).length"
            class="eye locate"
            title="定位到本组全部图层"
            @click.stop="$emit('locate-group', loadedIn(group).map((l) => l.path))"
          >⌖</span>
        </div>
        <ul v-show="!group.collapsed">
          <li
            v-for="layer in group.layers"
            :key="layer.path"
            :class="{ selected: selectedPath === layer.path }"
            :title="isLoaded(layer.path) ? `${layer.path}\n单击选择，双击定位` : layer.path"
            @click="select(layer)"
            @dblclick="locate(layer)"
          >
            <span
              class="eye"
              :class="{ disabled: !isLoaded(layer.path) }"
              :title="isLoaded(layer.path)
                ? (isHidden(layer.path) ? '点击显示' : '点击隐藏')
                : '未加载，无法切换显示'"
              @click.stop="toggleLayer(layer)"
            >{{ isLoaded(layer.path) ? (isHidden(layer.path) ? '◌' : '◉') : '·' }}</span>
            <span class="dot" :class="layer.kind"></span>
            <span class="name">
              <span
                v-for="(seg, i) in highlightSegments(layer.name, query)"
                :key="i"
                :class="{ hit: seg.match }"
              >{{ seg.text }}</span>
            </span>
            <span v-if="isUnreachable(layer.path)" class="warn" title="本地路径，Web 端无法直接访问">
              本地
            </span>
          </li>
        </ul>
      </div>

      <div v-if="unreachable.length" class="notice">
        本地文件不会随工程保存，请点工具栏「关联本地数据」重新选择目录。
      </div>

      <div v-if="filteredViewPoints.length" class="group">
        <div class="group-head"><span class="caret">▾</span><span>视点</span>
          <span class="count">{{ filteredViewPoints.length }}</span>
          <span
            class="vp-sort"
            :title="vpSort === 'name' ? '当前按名称排序，点击恢复工程顺序' : '当前为工程顺序，点击按名称排序'"
            @click.stop="toggleViewPointSort"
          >{{ vpSort === 'name' ? '名称 ⇅' : '原序 ⇅' }}</span>
        </div>
        <ul>
          <li
            v-for="vp in filteredViewPoints"
            :key="originalIndex(vp)"
            :title="`点击跳转到该视点\n${JSON.stringify(vp.vp)}`"
            class="clickable"
            @click="$emit('viewpoint', vp.name)"
          >
            <span class="dot vp"></span><span class="name">
              <span
                v-for="(seg, i) in highlightSegments(vp.name, query)"
                :key="i"
                :class="{ hit: seg.match }"
              >{{ seg.text }}</span>
            </span>
            <span
              class="vp-action"
              title="重命名视点"
              @click.stop="$emit('rename-viewpoint', originalIndex(vp))"
            >改名</span>
            <span
              class="vp-delete"
              title="删除视点"
              @click.stop="$emit('delete-viewpoint', originalIndex(vp))"
            >×</span>
          </li>
        </ul>
      </div>

      <div v-if="query.trim() && !hasMatches" class="empty">没有匹配的图层或视点</div>
    </template>

    <!-- 样式面板等附加内容由父组件传入 -->
    <slot />
  </aside>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { NormalizedProject, ProjectLayer } from '../types/sj';
import { filterLayers, filterViewPoints, sortViewPointsByName } from '../core/filter';
import { highlightSegments } from '../core/highlight';

const props = defineProps<{
  project: NormalizedProject | null;
  unreachable: ProjectLayer[];
  /** 已成功创建到场景里的图层路径；只有这些才能切换显示 */
  loaded: string[];
  /** 当前选中的图层路径（决定样式面板显示哪个图层） */
  selectedPath: string | null;
}>();

const emit = defineEmits<{
  viewpoint: [name: string];
  'toggle-layer': [path: string, visible: boolean];
  locate: [path: string];
  'select-layer': [path: string];
  'rename-viewpoint': [index: number];
  'delete-viewpoint': [index: number];
  'locate-group': [paths: string[]];
}>();

const collapsed = reactive<Record<string, boolean>>({});
const hidden = reactive(new Set<string>());
/** 图层/视点搜索关键词 */
const query = ref('');
/** 视点排序：工程原始顺序 / 按名称 */
const vpSort = ref<'original' | 'name'>('original');

// 切换工程/重新加载后，所有图层都是 show:true，同步重置本地显隐状态
watch(
  () => props.project?.key,
  () => hidden.clear(),
);

const labels: Record<ProjectLayer['kind'], string> = {
  image: '影像',
  terrain: '地形',
  oblique: '倾斜摄影',
  vector: '矢量',
};

const groups = computed(() =>
  (['image', 'terrain', 'vector', 'oblique'] as const).map((kind) => ({
    kind,
    label: labels[kind],
    layers: filterLayers(
      props.project?.layers.filter((l) => l.kind === kind) ?? [],
      query.value,
    ),
    collapsed: collapsed[kind] ?? false,
  })),
);

const filteredViewPoints = computed(() => {
  const matched = filterViewPoints(props.project?.viewPoints ?? [], query.value);
  return vpSort.value === 'name' ? sortViewPointsByName(matched) : matched;
});

function toggleViewPointSort(): void {
  vpSort.value = vpSort.value === 'name' ? 'original' : 'name';
}

const hasMatches = computed(() =>
  groups.value.some((g) => g.layers.length > 0) || filteredViewPoints.value.length > 0,
);

/** 搜索过滤后仍能拿到视点在工程原始数组中的下标 */
function originalIndex(vp: NormalizedProject['viewPoints'][number]): number {
  return props.project ? props.project.viewPoints.indexOf(vp) : -1;
}

function isUnreachable(path: string): boolean {
  return props.unreachable.some((l) => l.path === path);
}

function isLoaded(path: string): boolean {
  return props.loaded.includes(path);
}

function isHidden(path: string): boolean {
  return hidden.has(path);
}

function toggleCollapse(kind: string): void {
  collapsed[kind] = !collapsed[kind];
}

/** 单击图层：选中并显示样式面板（只有已加载的图层可操作） */
function select(layer: ProjectLayer): void {
  if (isLoaded(layer.path)) emit('select-layer', layer.path);
}

/** 双击图层：只有已加载的图层能定位 */
function locate(layer: ProjectLayer): void {
  if (isLoaded(layer.path)) emit('locate', layer.path);
}

/** 切换单个图层显隐；只有已创建到场景里的图层才可操作 */
function toggleLayer(layer: ProjectLayer): void {
  if (!isLoaded(layer.path)) return;
  const visible = isHidden(layer.path);
  if (visible) hidden.delete(layer.path);
  else hidden.add(layer.path);
  emit('toggle-layer', layer.path, visible);
}

function loadedIn(group: { layers: ProjectLayer[] }): ProjectLayer[] {
  return group.layers.filter((l) => isLoaded(l.path));
}

function allVisible(group: { layers: ProjectLayer[] }): boolean {
  return loadedIn(group).every((l) => !isHidden(l.path));
}

/** 分组显隐：一次切换本组所有已加载图层 */
function toggleGroup(group: { layers: ProjectLayer[] }): void {
  const visible = !allVisible(group);
  for (const layer of loadedIn(group)) {
    if (visible) hidden.delete(layer.path);
    else hidden.add(layer.path);
    emit('toggle-layer', layer.path, visible);
  }
}

const ALL_KINDS = ['image', 'terrain', 'vector', 'oblique'] as const;
const allCollapsed = computed(() => ALL_KINDS.every((k) => collapsed[k] === true));

/** 全部显示已加载图层 */
function showAllLayers(): void {
  for (const path of props.loaded) {
    hidden.delete(path);
    emit('toggle-layer', path, true);
  }
}

/** 全部隐藏已加载图层 */
function hideAllLayers(): void {
  for (const path of props.loaded) {
    hidden.add(path);
    emit('toggle-layer', path, false);
  }
}

/** 折叠/展开全部图层分组（视点分组不参与） */
function toggleAllCollapsed(): void {
  const next = !allCollapsed.value;
  for (const kind of ALL_KINDS) collapsed[kind] = next;
}
</script>

<style scoped>
.tree {
  width: 240px;
  flex: 0 0 240px;
  background: #252629;
  border-right: 1px solid #3a3d44;
  overflow-y: auto;
  font-size: 12.5px;
}

.tree-title {
  padding: 8px 10px;
  font-weight: 600;
  border-bottom: 1px solid #3a3d44;
  position: sticky;
  top: 0;
  background: #252629;
}

.empty { padding: 14px 10px; color: #8a9099; line-height: 1.6; }
.search {
  display: block;
  width: calc(100% - 20px);
  margin: 8px 10px;
  padding: 4px 7px;
  background: #1e1f22;
  color: #d0d3d8;
  border: 1px solid #4a4d54;
  border-radius: 3px;
  font-size: 12px;
  outline: none;
}
.search:focus { border-color: #4a90d9; }
.batch { display: flex; gap: 4px; padding: 0 10px 8px; }
.batch button { flex: 1 1 auto; font-size: 10.5px; padding: 2px 4px; }
.locate { color: #7fb4e8; }
.locate:hover { color: #a9d1ff; }
.group { border-bottom: 1px solid #2f3136; }
.group-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  color: #d0d3d8;
  cursor: pointer;
  user-select: none;
}
.caret { width: 10px; color: #8a9099; }
.count { margin-left: auto; color: #8a9099; font-size: 11px; }

.eye {
  cursor: pointer;
  color: #9fb6cc;
  font-size: 12px;
  line-height: 1;
  flex: 0 0 auto;
}
.eye:hover { color: #7fb4e8; }
.eye.disabled { color: #565a61; cursor: not-allowed; }

ul { list-style: none; margin: 0; padding: 0 0 6px 0; }
li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 26px;
  color: #b8bcc2;
}
li:hover { background: #2f3136; }
li.selected {
  background: #343a43;
  color: #fff;
  box-shadow: inset 2px 0 0 #4a90d9;
}
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name .hit {
  background: #4a90d9;
  color: #fff;
  border-radius: 2px;
}

.vp-sort {
  font-size: 10.5px;
  color: #7fb4e8;
  cursor: pointer;
  opacity: 0.7;
  white-space: nowrap;
}
.vp-sort:hover { opacity: 1; }

.dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.dot.image { background: #4a90d9; }
.dot.terrain { background: #8b6f47; }
.dot.vector { background: #4caf7d; }
.dot.oblique { background: #b06fd9; }
.dot.vp { background: #d9b24a; }

.clickable { cursor: pointer; }
.clickable:hover .hint { opacity: 1; }
.hint { margin-left: auto; font-size: 10.5px; color: #7fb4e8; opacity: 0.6; }
.vp-action {
  margin-left: auto;
  font-size: 10.5px;
  color: #7fb4e8;
  opacity: 0.65;
  cursor: pointer;
}
.vp-action:hover { opacity: 1; }
.vp-delete {
  font-size: 14px;
  line-height: 1;
  color: #8a9099;
  cursor: pointer;
}
.vp-delete:hover { color: #ff6b6b; }

.notice {
  margin: 8px 10px;
  padding: 7px 8px;
  border: 1px solid #5c4a22;
  border-radius: 4px;
  background: #2e2718;
  color: #e0a33a;
  line-height: 1.5;
  font-size: 11.5px;
}

.warn {
  margin-left: auto;
  font-size: 10.5px;
  color: #e0a33a;
  border: 1px solid #5c4a22;
  border-radius: 3px;
  padding: 0 4px;
}
</style>
