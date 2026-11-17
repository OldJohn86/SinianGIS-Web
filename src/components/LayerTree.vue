<template>
  <aside class="tree">
    <div class="tree-title">
      图层
      <span class="muted" v-if="project">· {{ project.title }}</span>
    </div>

    <div v-if="!project" class="empty">打开一个 .sj 工程后在这里显示图层</div>

    <template v-else>
      <div v-for="group in groups" :key="group.kind" class="group">
        <div class="group-head">
          <span class="caret">{{ group.collapsed ? '▸' : '▾' }}</span>
          <span>{{ group.label }}</span>
          <span class="count">{{ group.layers.length }}</span>
        </div>
        <ul v-show="!group.collapsed">
          <li v-for="layer in group.layers" :key="layer.path" :title="layer.path">
            <span class="dot" :class="layer.kind"></span>
            <span class="name">{{ layer.name }}</span>
            <span v-if="isUnreachable(layer.path)" class="warn" title="本地路径，Web 端无法直接访问">
              本地
            </span>
          </li>
        </ul>
      </div>

      <div v-if="project.viewPoints.length" class="group">
        <div class="group-head"><span class="caret">▾</span><span>视点</span>
          <span class="count">{{ project.viewPoints.length }}</span>
        </div>
        <ul>
          <li
            v-for="vp in project.viewPoints"
            :key="vp.name"
            :title="`点击跳转到该视点\n${JSON.stringify(vp.vp)}`"
            class="clickable"
            @click="$emit('viewpoint', vp.name)"
          >
            <span class="dot vp"></span><span class="name">{{ vp.name }}</span>
            <span class="hint">跳转</span>
          </li>
        </ul>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import type { NormalizedProject, ProjectLayer } from '../types/sj';

const props = defineProps<{
  project: NormalizedProject | null;
  unreachable: ProjectLayer[];
}>();

defineEmits<{
  viewpoint: [name: string];
}>();

const collapsed = reactive<Record<string, boolean>>({});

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
    layers: props.project?.layers.filter((l) => l.kind === kind) ?? [],
    collapsed: collapsed[kind] ?? false,
  })),
);

function isUnreachable(path: string): boolean {
  return props.unreachable.some((l) => l.path === path);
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
.group { border-bottom: 1px solid #2f3136; }
.group-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  color: #d0d3d8;
}
.caret { width: 10px; color: #8a9099; }
.count { margin-left: auto; color: #8a9099; font-size: 11px; }

ul { list-style: none; margin: 0; padding: 0 0 6px 0; }
li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 26px;
  color: #b8bcc2;
}
li:hover { background: #2f3136; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.dot.image { background: #4a90d9; }
.dot.terrain { background: #8b6f47; }
.dot.vector { background: #4caf7d; }
.dot.oblique { background: #b06fd9; }
.dot.vp { background: #d9b24a; }

.clickable { cursor: pointer; }
.clickable:hover .hint { opacity: 1; }
.hint { margin-left: auto; font-size: 10.5px; color: #7fb4e8; opacity: 0.6; }

.warn {
  margin-left: auto;
  font-size: 10.5px;
  color: #e0a33a;
  border: 1px solid #5c4a22;
  border-radius: 3px;
  padding: 0 4px;
}
</style>
