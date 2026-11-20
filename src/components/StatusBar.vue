<template>
  <footer class="statusbar">
    <span v-if="cursor" class="coord">
      经度 / 纬度：<strong>{{ lonLat }}</strong>
      <span class="sep">|</span>
      高程：<strong>{{ height }}</strong>
    </span>
    <span v-else class="muted">移动鼠标到地球上查看经纬度</span>

    <span class="spacer"></span>
    <span class="muted">{{ projectCount }} 个工程 · 双击图层可定位</span>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { formatHeight, formatLonLat } from '../core/format';
import type { CursorInfo } from '../core/geo';

const props = defineProps<{
  cursor: CursorInfo | null;
  projectCount: number;
}>();

const lonLat = computed(() =>
  props.cursor ? formatLonLat(props.cursor.lon, props.cursor.lat) : '—');
const height = computed(() =>
  props.cursor ? formatHeight(props.cursor.height) : '—');
</script>

<style scoped>
.statusbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  height: 24px;
  padding: 0 10px;
  background: #1e1f22;
  border-top: 1px solid #3a3d44;
  color: #b8bcc2;
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
}
.coord strong { color: #e6e8eb; font-weight: 600; }
.sep { color: #565a61; margin: 0 2px; }
.spacer { flex: 1 1 auto; }
.muted { color: #8a9099; }
</style>
