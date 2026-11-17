<template>
  <div class="tabbar" v-if="projects.length > 0">
    <div
      v-for="p in projects"
      :key="p.key"
      class="tab"
      :class="{ active: p.key === activeKey }"
      @click="$emit('select', p.key)"
    >
      <span class="title">{{ p.title }}</span>
      <span class="close" title="关闭工程" @click.stop="$emit('close', p.key)">×</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { NormalizedProject } from '../types/sj';

defineProps<{
  projects: NormalizedProject[];
  activeKey: string | null;
}>();

defineEmits<{
  select: [key: string];
  close: [key: string];
}>();
</script>

<style scoped>
.tabbar {
  display: flex;
  gap: 2px;
  padding: 0 8px;
  background: #1e1f22;
  border-bottom: 1px solid #3a3d44;
  flex: 0 0 auto;
  overflow-x: auto;
}

.tab {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  cursor: pointer;
  background: #2a2b2f;
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 4px 4px 0 0;
  white-space: nowrap;
  color: #b8bcc2;
}

.tab.active { background: #35373c; color: #fff; border-color: #4a4d54; }
.tab .close { opacity: 0.55; font-size: 15px; line-height: 1; }
.tab .close:hover { opacity: 1; color: #ff6b6b; }
</style>
