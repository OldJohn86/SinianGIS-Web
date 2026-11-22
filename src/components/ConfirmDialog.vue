<template>
  <div v-if="open" class="overlay" @click.self="$emit('cancel')">
    <div class="dialog" role="dialog" aria-modal="true" :aria-label="title">
      <div class="dialog-title">{{ title }}</div>
      <div class="dialog-message">{{ message }}</div>
      <label v-if="showSuppress" class="suppress">
        <input v-model="suppress" type="checkbox" /> 不再提示
      </label>
      <div class="actions">
        <button @click="$emit('cancel')">取消</button>
        <button class="danger" @click="confirm">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{
  open: boolean;
  title: string;
  message: string;
  showSuppress?: boolean;
}>();

const emit = defineEmits<{
  confirm: [suppress: boolean];
  cancel: [];
}>();

const suppress = ref(false);
watch(() => props.open, (open) => {
  if (!open) suppress.value = false;
});

function confirm(): void {
  emit('confirm', suppress.value);
}
</script>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}
.dialog {
  width: min(360px, calc(100vw - 40px));
  padding: 16px 18px 14px;
  background: #26272b;
  border: 1px solid #4a4d54;
  border-radius: 6px;
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.5);
  color: #d0d3d8;
}
.dialog-title { font-weight: 600; margin-bottom: 8px; }
.dialog-message { font-size: 12.5px; line-height: 1.6; color: #b8bcc2; }
.suppress {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  color: #8a9099;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.suppress input { margin: 0; }
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.actions button { min-width: 64px; }
.actions .danger { background: #b0473f; border-color: #b0473f; color: #fff; }
</style>
