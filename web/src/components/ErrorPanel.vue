<script setup lang="ts">
import type { ParseError } from '@davinci/engine';

defineProps<{
  errors: ParseError[];
}>();
</script>

<template>
  <div v-if="errors.length > 0" class="error-panel">
    <div class="error-header">
      <span class="error-icon">⚠</span>
      <span>{{ errors.length }} {{ errors.length === 1 ? 'error' : 'errors' }}</span>
    </div>
    <div class="error-list">
      <div
        v-for="(error, index) in errors"
        :key="index"
        class="error-item"
      >
        <span class="error-line">Line {{ error.line }}:</span>
        <span class="error-message">{{ error.message }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.error-panel {
  background: #fef2f2;
  border-top: 1px solid #fecaca;
  padding: 8px 16px;
  font-size: 13px;
  max-height: 120px;
  overflow-y: auto;
}

.error-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: #991b1b;
  margin-bottom: 8px;
}

.error-icon {
  font-size: 16px;
}

.error-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.error-item {
  display: flex;
  gap: 8px;
  color: #7f1d1d;
}

.error-line {
  font-weight: 500;
  white-space: nowrap;
}

.error-message {
  word-break: break-word;
}

/* Dark theme */
:root.dark .error-panel {
  background: #450a0a;
  border-color: #7f1d1d;
}

:root.dark .error-header {
  color: #fca5a5;
}

:root.dark .error-item {
  color: #fecaca;
}
</style>
