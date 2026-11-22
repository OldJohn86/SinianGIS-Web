<template>
  <div class="tabbar" v-if="projects.length > 0">
    <div
      v-for="p in projects"
      :key="p.key"
      class="tab"
      :class="{ active: p.key === activeKey }"
      @click="$emit('select', p.key)"
    >
      <input
        v-if="editingKey === p.key"
        class="title-edit"
        :value="editName"
        maxlength="60"
        @click.stop
        @dblclick.stop
        @input="onInput"
        @keydown.enter.prevent="commit"
        @keydown.esc.prevent="cancel"
        @blur="commit"
      />
      <span v-else class="title" :title="`${p.title}（双击重命名）`" @dblclick.stop="startEdit(p.key, p.title)">
        {{ p.title }}
      </span>
      <span class="close" title="关闭工程" @click.stop="$emit('close', p.key)">×</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { NormalizedProject } from '../types/sj';

defineProps<{
  projects: NormalizedProject[];
  activeKey: string | null;
}>();

const emit = defineEmits<{
  select: [key: string];
  close: [key: string];
  rename: [key: string, title: string];
}>();

const editingKey = ref<string | null>(null);
const editName = ref('');

function onInput(e: Event): void {
  editName.value = (e.target as HTMLInputElement).value;
}

function startEdit(key: string, title: string): void {
  editingKey.value = key;
  editName.value = title;
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>('.tab .title-edit');
    input?.focus();
    input?.select();
  });
}

function commit(): void {
  const key = editingKey.value;
  if (!key) return;
  editingKey.value = null;
  const title = editName.value.trim();
  if (title) emit('rename', key, title);
}

function cancel(): void {
  editingKey.value = null;
}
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

.title-edit {
  width: 140px;
  padding: 1px 4px;
  background: #1e1f22;
  color: #fff;
  border: 1px solid #4a90d9;
  border-radius: 3px;
  font-size: 12.5px;
  outline: none;
}
</style>
