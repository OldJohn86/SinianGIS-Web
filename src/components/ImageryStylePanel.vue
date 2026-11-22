<template>
  <section class="style-panel">
    <div class="title">
      影像样式
      <span class="layer" :title="path">{{ path }}</span>
    </div>

    <label class="row">
      <span>透明度</span>
      <input
        type="range" min="0" max="1" step="0.05"
        :value="style.opacity" @input="onOpacity"
      />
      <span class="value">{{ Math.round(style.opacity * 100) }}%</span>
    </label>
  </section>
</template>

<script setup lang="ts">
import type { ImageryStyle } from '../core/style';

const props = defineProps<{
  path: string;
  style: ImageryStyle;
}>();

const emit = defineEmits<{
  change: [style: ImageryStyle];
}>();

function onOpacity(e: Event): void {
  const value = Number((e.target as HTMLInputElement).value);
  if (!isFinite(value)) return;
  emit('change', { opacity: Math.min(1, Math.max(0, value)) });
}
</script>

<style scoped>
.style-panel {
  border-top: 1px solid #3a3d44;
  padding: 8px 10px 10px;
  background: #232427;
  flex: 0 0 auto;
}
.title {
  font-weight: 600;
  color: #d0d3d8;
  margin-bottom: 7px;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.layer {
  color: #8a9099;
  font-weight: 400;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 5px 0;
  color: #b8bcc2;
  font-size: 11.5px;
}
.row > span:first-child { width: 42px; flex: 0 0 42px; }
.row input[type='range'] { flex: 1 1 auto; min-width: 0; }
.value { width: 36px; text-align: right; color: #e6e8eb; }
</style>
