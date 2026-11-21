<template>
  <section class="style-panel">
    <div class="title">
      矢量样式
      <span class="layer" :title="path">{{ path }}</span>
    </div>

    <label class="row">
      <span>线颜色</span>
      <input type="color" :value="local.strokeHex" @input="onColor('strokeHex', $event)" />
    </label>

    <label class="row">
      <span>线宽</span>
      <input
        type="range" min="0.5" max="10" step="0.5"
        :value="local.strokeWidth" @input="onNumber('strokeWidth', $event)"
      />
      <span class="value">{{ local.strokeWidth }}</span>
    </label>

    <label class="row">
      <span>填充色</span>
      <input type="color" :value="local.fillHex" @input="onColor('fillHex', $event)" />
    </label>

    <label class="row">
      <span>透明度</span>
      <input
        type="range" min="0" max="1" step="0.05"
        :value="local.alpha" @input="onNumber('alpha', $event)"
      />
      <span class="value">{{ Math.round(local.alpha * 100) }}%</span>
    </label>

    <label class="row">
      <span>标注</span>
      <select :value="local.labelField ?? ''" @change="onLabelField">
        <option value="">无</option>
        <option v-for="field in fields" :key="field" :value="field">{{ field }}</option>
      </select>
    </label>

    <label class="row" v-if="local.labelField">
      <span>字号</span>
      <input
        type="range" min="8" max="32" step="1"
        :value="local.labelSize ?? 14" @input="onNumber('labelSize', $event)"
      />
      <span class="value">{{ local.labelSize ?? 14 }}</span>
    </label>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { VectorStyle } from '../core/style';

const props = defineProps<{
  path: string;
  style: VectorStyle;
  /** GeoJSON 属性字段，供「标注」下拉选择 */
  fields: string[];
}>();

const emit = defineEmits<{
  change: [style: VectorStyle];
}>();

// 本地副本：滑杆/颜色选择器会连续触发 input，若每次都基于 props 组装，
// props 还没回流时后一个事件会覆盖前一个修改。本地同步更新再提交。
const local = ref<VectorStyle>({ ...props.style });
watch(
  () => props.style,
  (s) => { local.value = { ...s }; },
);

function patch(key: keyof VectorStyle, value: VectorStyle[keyof VectorStyle]): void {
  local.value = { ...local.value, [key]: value };
  emit('change', local.value);
}

function onColor(key: 'strokeHex' | 'fillHex', e: Event): void {
  patch(key, (e.target as HTMLInputElement).value);
}

function onNumber(key: 'strokeWidth' | 'alpha' | 'labelSize', e: Event): void {
  const value = Number((e.target as HTMLInputElement).value);
  if (!isFinite(value)) return;
  patch(key, value);
}

function onLabelField(e: Event): void {
  const value = (e.target as HTMLSelectElement).value;
  patch('labelField', value || undefined);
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
.row input[type='color'] {
  width: 34px;
  height: 20px;
  padding: 0;
  border: 1px solid #4a4d54;
  background: none;
  cursor: pointer;
}
.row input[type='range'] { flex: 1 1 auto; min-width: 0; }
.row select {
  flex: 1 1 auto;
  min-width: 0;
  height: 22px;
  background: #2a2b2f;
  color: #d0d3d8;
  border: 1px solid #4a4d54;
  border-radius: 3px;
  font-size: 11.5px;
}
.value { width: 36px; text-align: right; color: #e6e8eb; }
</style>
