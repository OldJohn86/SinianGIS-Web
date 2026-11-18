<template>
  <div class="toolbar">
    <strong>SinianGIS Web</strong>
    <span class="tool-sep"></span>

    <button @click="$emit('open')" title="也可以直接把 .sj 文件拖进窗口">打开工程 (.sj)</button>
    <span class="muted drop-hint">或拖入 .sj</span>
    <button @click="$emit('link-local')" title="选择本地目录，按文件名匹配工程里的本地路径（支持 GeoJSON 与 GeoTIFF）">
      关联本地数据
    </button>
    <button @click="$emit('open-demo')">打开示例</button>
    <button :disabled="projectCount === 0" @click="$emit('save-sj')" title="把当前工程导出为 .sj 文件">
      保存 .sj
    </button>
    <button :disabled="projectCount === 0" @click="$emit('save-viewpoint')" title="把当前视角存为工程视点">
      存视点
    </button>

    <span class="tool-sep"></span>

    <button
      :class="{ active: measuring }"
      @click="$emit('toggle-measure')"
    >{{ measuring ? '测量中' : '测量' }}</button>
    <button :disabled="!measuring" @click="$emit('measure-clear')">清空</button>

    <span class="tool-sep"></span>
    <button @click="$emit('toggle-tree')">图层树</button>

    <span class="spacer"></span>
    <span class="muted" v-if="measureSummary">{{ measureSummary }}</span>
    <span class="muted">{{ projectCount }} 个工程</span>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  projectCount: number;
  measuring: boolean;
  measureSummary: string;
}>();

defineEmits<{
  open: [];
  'open-demo': [];
  'link-local': [];
  'save-sj': [];
  'save-viewpoint': [];
  'toggle-measure': [];
  'measure-clear': [];
  'toggle-tree': [];
}>();
</script>

<style scoped>
button.active { background: #d9534f; border-color: #d9534f; color: #fff; }
button:disabled { opacity: 0.45; cursor: default; }
.drop-hint { font-size: 11px; }
</style>
