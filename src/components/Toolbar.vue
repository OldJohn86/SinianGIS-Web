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
    <button
      :disabled="!measuring || measurePointCount === 0"
      title="撤销最后一个测量点"
      @click="$emit('measure-undo')"
    >撤销</button>
    <button :disabled="!measuring" @click="$emit('measure-clear')">清空</button>
    <button
      :disabled="!measureExportable"
      title="导出当前测量结果为 GeoJSON"
      @click="$emit('measure-export')"
    >导出</button>
    <button
      :disabled="!measureExportable"
      title="导出坐标表 CSV"
      @click="$emit('measure-export-csv')"
    >CSV</button>
    <button
      :disabled="!measureExportable"
      title="导出 KML"
      @click="$emit('measure-export-kml')"
    >KML</button>
    <select
      class="measure-mode"
      :disabled="!measuring"
      :value="measureMode"
      title="测量类型"
      @change="onMeasureMode"
    >
      <option value="distance">距离</option>
      <option value="area">面积</option>
    </select>
    <select
      class="measure-unit"
      :disabled="!measuring"
      :value="measureUnit"
      title="测量单位"
      @change="onMeasureUnit"
    >
      <template v-if="measureMode === 'area'">
        <option value="auto">自动</option>
        <option value="m2">平方米</option>
        <option value="km2">平方千米</option>
        <option value="mu">亩</option>
        <option value="ha">公顷</option>
      </template>
      <template v-else>
        <option value="auto">自动</option>
        <option value="m">米</option>
        <option value="km">千米</option>
      </template>
    </select>
    <label
      class="ground-toggle"
      :class="{ disabled: measureGroundDisabled }"
      :title="measureGroundDisabled ? '需要先开启测量并加载支持高程采样的地形' : '测量线贴地'"
    >
      <input
        type="checkbox" :checked="measureGround" :disabled="measureGroundDisabled"
        @change="onMeasureGround"
      />
      贴地
    </label>

    <select
      class="recent"
      :disabled="recentTitles.length === 0"
      :title="recentTitles.length ? '最近关闭的工程' : '暂无最近工程'"
      @change="onRecent"
    >
      <option value="">最近工程</option>
      <option v-for="(title, i) in recentTitles" :key="i" :value="i">{{ title }}</option>
    </select>

    <span class="tool-sep"></span>
    <label
      class="terrain-toggle"
      :class="{ disabled: terrainDisabled }"
      :title="terrainDisabled
        ? '地球尚未就绪'
        : 'Cesium World Terrain（需要 ion token；提供真实高程，可解锁贴地测量）'"
    >
      <input
        type="checkbox" :checked="terrain" :disabled="terrainDisabled"
        @change="onTerrain"
      />
      地形
    </label>
    <button
      class="token-btn"
      :title="ionTokenSaved
        ? 'Cesium ion Token：已保存（点击查看/更换/清除）'
        : 'Cesium ion Token：未保存（点击设置）'"
      @click="$emit('manage-ion-token')"
    >Token</button>

    <label class="basemap" title="在线底图，独立于工程图层">
      底图
      <select :value="basemap" :disabled="basemapDisabled" @change="onBasemap">
        <option v-for="b in BASEMAPS" :key="b.id" :value="b.id">{{ b.label }}</option>
      </select>
    </label>

    <span class="tool-sep"></span>
    <button @click="$emit('toggle-tree')">图层树</button>

    <span class="spacer"></span>
    <span class="muted" v-if="measureSummary">{{ measureSummary }}</span>
    <span class="muted">{{ projectCount }} 个工程</span>
  </div>
</template>

<script setup lang="ts">
import { nextTick } from 'vue';
import { BASEMAPS, type BasemapId } from '../core/basemaps';
import type { MeasureMode, MeasureUnit } from '../core/measure';

const props = defineProps<{
  projectCount: number;
  measuring: boolean;
  measureSummary: string;
  measureMode: MeasureMode;
  measureUnit: MeasureUnit;
  measureExportable: boolean;
  /** 已布点数，用于启用/禁用撤销按钮 */
  measurePointCount: number;
  measureGround: boolean;
  measureGroundDisabled: boolean;
  basemap: BasemapId;
  basemapDisabled: boolean;
  terrain: boolean;
  terrainDisabled: boolean;
  ionTokenSaved: boolean;
  /** 最近关闭的工程标题，供下拉菜单显示 */
  recentTitles: string[];
}>();

const emit = defineEmits<{
  open: [];
  'open-demo': [];
  'link-local': [];
  'save-sj': [];
  'save-viewpoint': [];
  'toggle-measure': [];
  'measure-undo': [];
  'measure-clear': [];
  'measure-mode': [mode: MeasureMode];
  'measure-unit': [unit: MeasureUnit];
  'measure-export': [];
  'measure-export-csv': [];
  'measure-export-kml': [];
  'measure-ground': [on: boolean];
  'toggle-tree': [];
  basemap: [id: string];
  'open-recent': [index: number];
  'toggle-terrain': [on: boolean];
  'manage-ion-token': [];
}>();

function onBasemap(e: Event): void {
  emit('basemap', (e.target as HTMLSelectElement).value);
}

function onTerrain(e: Event): void {
  const el = e.target as HTMLInputElement;
  emit('toggle-terrain', el.checked);
  // 父组件可能因为取消输入/加载失败而不接受该状态；等本轮回流后还原 DOM
  nextTick(() => { el.checked = props.terrain; });
}

function onMeasureGround(e: Event): void {
  emit('measure-ground', (e.target as HTMLInputElement).checked);
}

function onMeasureMode(e: Event): void {
  emit('measure-mode', (e.target as HTMLSelectElement).value as MeasureMode);
}

function onMeasureUnit(e: Event): void {
  emit('measure-unit', (e.target as HTMLSelectElement).value as MeasureUnit);
}

function onRecent(e: Event): void {
  const el = e.target as HTMLSelectElement;
  const value = el.value;
  // 重置为占位项，允许连续选择同一项
  el.value = '';
  if (value !== '') emit('open-recent', Number(value));
}
</script>

<style scoped>
button.active { background: #d9534f; border-color: #d9534f; color: #fff; }
button:disabled { opacity: 0.45; cursor: default; }
.drop-hint { font-size: 11px; }
.ground-toggle,
.terrain-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #b8bcc2;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.ground-toggle.disabled,
.terrain-toggle.disabled { opacity: 0.45; cursor: default; }
.ground-toggle input,
.terrain-toggle input { margin: 0; }
.basemap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #b8bcc2;
  font-size: 12px;
  white-space: nowrap;
}
.basemap select:disabled { opacity: 0.45; cursor: default; }
.recent {
  height: 22px;
  background: #2a2b2f;
  color: #d0d3d8;
  border: 1px solid #4a4d54;
  border-radius: 3px;
  font-size: 11.5px;
}
.recent:disabled { opacity: 0.45; cursor: default; }
.measure-mode,
.measure-unit {
  height: 22px;
  background: #2a2b2f;
  color: #d0d3d8;
  border: 1px solid #4a4d54;
  border-radius: 3px;
  font-size: 11.5px;
}
.measure-mode:disabled,
.measure-unit:disabled { opacity: 0.45; cursor: default; }
.token-btn { font-size: 11px; padding: 2px 6px; }
</style>
