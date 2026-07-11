<script setup lang="ts">
import type { Diagnostic } from '@davinci/engine';

defineProps<{
  errors: Diagnostic[];
}>();
</script>

<template>
  <div v-if="errors.length > 0" class="error-panel">
    <div class="error-header">
      <span class="error-icon">⚠</span>
      <span>{{ errors.length }} {{ errors.length === 1 ? 'issue' : 'issues' }}</span>
    </div>
    <div class="error-list">
      <div
        v-for="(error, index) in errors"
        :key="index"
        class="error-item"
        :class="`severity-${error.severity}`"
      >
        <span class="error-line">Line {{ error.line }}</span>
        <span class="error-chip" :class="`chip-${error.severity}`">
          {{ error.severity === 'error' ? 'error' : 'warn' }}
        </span>
        <span class="error-message">{{ error.message }}</span>
        <span v-if="error.hint" class="error-hint">{{ error.hint }}</span>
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
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  color: #7f1d1d;
}

.error-item.severity-warning {
  color: #92400e;
}

.error-line {
  font-weight: 500;
  white-space: nowrap;
}

.error-chip {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 1px 5px;
  border-radius: 4px;
  white-space: nowrap;
}

.chip-error {
  background: #fecaca;
  color: #991b1b;
}

.chip-warning {
  background: #fde68a;
  color: #92400e;
}

.error-message {
  word-break: break-word;
}

.error-hint {
  color: #2563eb;
  font-style: italic;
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

:root.dark .error-item.severity-warning {
  color: #fcd34d;
}

:root.dark .chip-error {
  background: #7f1d1d;
  color: #fecaca;
}

:root.dark .chip-warning {
  background: #92400e;
  color: #fde68a;
}

:root.dark .error-hint {
  color: #93c5fd;
}
</style>