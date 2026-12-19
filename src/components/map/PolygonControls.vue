<template>
  <div class="polygon-controls">
    <span class="drawing-hint" aria-live="polite">{{ $t('workspace.points') }} · {{ vertexCount }}</span>
    <button class="polygon-btn" :disabled="!vertexCount" @click="$emit('undo')">{{ $t('workspace.undo') }}</button>
    <button class="polygon-btn finish" :disabled="vertexCount < 3" @click="$emit('finish')">{{ $t('workspace.finish') }}</button>
    <button class="polygon-btn cancel" @click="$emit('clear')">{{ $t('common.cancel') }}</button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ vertexCount: number }>();

defineEmits<{
  undo: [];
  finish: [];
  clear: [];
}>();
</script>

<style scoped>
.polygon-controls {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1000;
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(22, 27, 22, 0.92);
  border: 1px solid rgba(245, 240, 232, 0.14);
  border-radius: 12px;
  padding: 8px 14px;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
}

.polygon-btn {
  background: rgba(245, 240, 232, 0.08);
  border: 1px solid rgba(245, 240, 232, 0.16);
  border-radius: 8px;
  color: #d4cfc8;
  font-size: 13px;
  padding: 5px 12px;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}

.polygon-btn:hover:not(:disabled) {
  background: rgba(245, 240, 232, 0.14);
  color: #f5f0e8;
}

.polygon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.polygon-btn.finish {
  border-color: rgba(16, 185, 129, 0.5);
  color: #10b981;
}

.polygon-btn.finish:hover:not(:disabled) {
  background: rgba(16, 185, 129, 0.15);
}

.polygon-btn.cancel {
  border-color: rgba(239, 68, 68, 0.4);
  color: #f87171;
}

.polygon-btn.cancel:hover {
  background: rgba(239, 68, 68, 0.12);
}

.drawing-hint {
  font-size: 12px;
  color: #f59e0b;
  white-space: nowrap;
}

@media (max-width: 767px), (pointer: coarse) {
  .polygon-controls {
    width: max-content;
    max-width: calc(100% - 20px);
    flex-wrap: wrap;
    justify-content: center;
    bottom: max(34px, env(safe-area-inset-bottom));
  }
  .drawing-hint { width: 100%; text-align: center; }
  .polygon-btn { min-height: 44px; padding: 5px 8px; }
}
</style>
