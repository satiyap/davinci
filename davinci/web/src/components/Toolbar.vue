<script setup lang="ts">
const props = defineProps<{
  zoom: number;
}>();

const emit = defineEmits<{
  (e: 'export-svg'): void;
  (e: 'export-png'): void;
  (e: 'update:zoom', value: number): void;
  (e: 'show-help'): void;
}>();

const zoomIn = () => emit('update:zoom', Math.min(props.zoom + 0.25, 3));
const zoomOut = () => emit('update:zoom', Math.max(props.zoom - 0.25, 0.25));
const resetZoom = () => emit('update:zoom', 1);
</script>

<template>
  <div class="toolbar">
    <div class="toolbar-left">
      <span class="brand">Davinci Viewer</span>
      <div class="sep"></div>
      <div class="zoom-group">
        <button class="tb icon" @click="zoomOut" title="Zoom Out (⌘−)">−</button>
        <button class="tb zoom-val" @click="resetZoom" title="Reset Zoom">{{ Math.round(zoom * 100) }}%</button>
        <button class="tb icon" @click="zoomIn" title="Zoom In (⌘+)">+</button>
      </div>
    </div>

    <div class="toolbar-right">
      <button class="tb" @click="$emit('export-svg')" title="Download SVG">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        SVG
      </button>
      <button class="tb" @click="$emit('export-png')" title="Download PNG">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        PNG
      </button>
      <button class="tb" @click="$emit('show-help')" title="Help & Examples">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        Help
      </button>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #fafafa;
  border-bottom: 1px solid #e5e7eb;
  gap: 8px;
  min-height: 40px;
}

.toolbar-left, .toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.brand {
  font-size: 13px;
  font-weight: 600;
  color: #1e40af;
  letter-spacing: -0.3px;
}

.sep {
  width: 1px;
  height: 18px;
  background: #e5e7eb;
  margin: 0 4px;
}

.tb {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: #fff;
  color: #374151;
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.12s;
  line-height: 1;
}

.tb:hover { background: #f3f4f6; border-color: #d1d5db; }
.tb:active { background: #e5e7eb; }

.tb.icon {
  padding: 5px 8px;
  font-size: 15px;
  font-weight: 500;
}

.zoom-group {
  display: flex;
  gap: 0;
}
.zoom-group .tb { border-radius: 0; border-right-width: 0; }
.zoom-group .tb:first-child { border-radius: 6px 0 0 6px; }
.zoom-group .tb:last-child { border-radius: 0 6px 6px 0; border-right-width: 1px; }

.zoom-val {
  min-width: 52px;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

.caret { font-size: 10px; opacity: 0.5; }
</style>
