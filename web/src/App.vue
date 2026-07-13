<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import Editor from './components/Editor.vue';
import DiagramView from './components/DiagramView.vue';
import Toolbar from './components/Toolbar.vue';
import ErrorPanel from './components/ErrorPanel.vue';
import HelpPanel from './components/HelpPanel.vue';
import { parseDiagram, renderDiagram, type Diagnostic } from '@davinci/engine';
import { setDirection } from './composables/useDirectives';
import { useStorage } from './composables/useStorage';
import { useUrlShare } from './composables/useUrlShare';
import { useExport } from './composables/useExport';

const { loadCode, saveCode } = useStorage();
const { decodeFromUrl, updateUrlHash } = useUrlShare();
const { downloadSvg, downloadPng } = useExport();

// Default diagram
const defaultCode = `title: Sequence Diagram Example

participant Client
participant Server
participant Database

Client -> Server: HTTP Request
activate Server
Server -> Database: Query
activate Database
Database --> Server: Results
deactivate Database
Server --> Client: HTTP Response
deactivate Server

note over Client: Process response`;

// Try to load from URL first, then localStorage, then use default
const initialCode = decodeFromUrl() || loadCode() || defaultCode;

const code = ref(initialCode);
const zoom = ref(1);
const dividerPosition = ref(25);
const showHelp = ref(false);

// Parse and render (dispatch handles all diagram types). Parsing is cheap
// and runs every keystroke (so diagnostics stay live), but rendering is
// debounced — architecture layout races the spacing presets for rule
// conformance (Hotfix 13 W1), which is too expensive to run per keystroke.
const parseResult = computed(() => parseDiagram(code.value));
const svg = ref('');
let renderTimeout: ReturnType<typeof setTimeout> | null = null;
watch(code, () => {
  if (renderTimeout) clearTimeout(renderTimeout);
  renderTimeout = setTimeout(() => {
    svg.value = parseResult.value ? renderDiagram(parseResult.value, 'default') : '';
  }, 350);
}, { immediate: true });
const errors = computed<Diagnostic[]>(() => parseResult.value?.diagnostics ?? []);
const diagramType = computed(() => parseResult.value?.kind ?? 'sequence');

// Arrange menu: every control edits the DSL text (single source of truth).
const handleSetDirection = (dir: 'TB' | 'LR') => { code.value = setDirection(code.value, dir); };

// Save to localStorage on code change (debounced)
let saveTimeout: ReturnType<typeof setTimeout> | null = null;
watch(code, (newCode) => {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveCode(newCode);
    updateUrlHash(newCode);
  }, 500);
});

// Apply theme on mount
onMounted(() => {
});

// Handlers
const exportFilename = (ext: string) => {
  const title = parseResult.value?.sequence?.title ?? parseResult.value?.workflow?.title ?? parseResult.value?.architecture?.title;
  const base = title ? title.replace(/\n/g, ' ').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-') : 'davinci-sequence-diagram';
  return `${base}.${ext}`;
};

const handleExportSvg = () => {
  downloadSvg(svg.value, exportFilename('svg'));
};

const handleExportPng = async () => {
  await downloadPng(svg.value, exportFilename('png'));
};

// Resizer
const isResizing = ref(false);
const containerRef = ref<HTMLElement | null>(null);

const startResize = () => {
  isResizing.value = true;
  document.addEventListener('mousemove', onResize);
  document.addEventListener('mouseup', stopResize);
};

const onResize = (e: MouseEvent) => {
  if (!isResizing.value || !containerRef.value) return;
  const rect = containerRef.value.getBoundingClientRect();
  const position = ((e.clientX - rect.left) / rect.width) * 100;
  dividerPosition.value = Math.max(20, Math.min(80, position));
};

const stopResize = () => {
  isResizing.value = false;
  document.removeEventListener('mousemove', onResize);
  document.removeEventListener('mouseup', stopResize);
};

const editorTheme = computed((): 'light' | 'dark' => {
  return 'light';
});

const editorRef = ref<InstanceType<typeof Editor> | null>(null);
const handleLineClick = (line: number) => {
  editorRef.value?.goToLine(line);
};
</script>

<template>
  <div class="app">
    <Toolbar
      :zoom="zoom"
      :diagram-type="diagramType"
      @update:zoom="zoom = $event"
      @export-svg="handleExportSvg"
      @export-png="handleExportPng"
      @show-help="showHelp = true"
      @set-direction="handleSetDirection"
    />

    <div ref="containerRef" class="main-container">
      <div class="editor-panel" :style="{ width: `${dividerPosition}%` }">
        <Editor ref="editorRef" v-model="code" :theme="editorTheme" />
        <ErrorPanel :errors="errors" />
      </div>

      <div
        class="divider"
        :class="{ resizing: isResizing }"
        @mousedown="startResize"
      ></div>

      <div class="preview-panel" :style="{ width: `${100 - dividerPosition}%` }">
        <DiagramView :svg="svg" :zoom="zoom" @line-click="handleLineClick" @update:zoom="zoom = $event" />
      </div>
    </div>

    <HelpPanel v-if="showHelp" @close="showHelp = false" @load-example="code = $event" />
  </div>
</template>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html, body, #app {
  height: 100%;
  width: 100%;
  overflow: hidden;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
}
</style>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: #ffffff;
  color: #1a1a1a;
}

.app.dark {
  background: #1e1e1e;
  color: #d4d4d4;
}

.main-container {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.editor-panel {
  display: flex;
  flex-direction: column;
  min-width: 200px;
  overflow: hidden;
}

.preview-panel {
  flex: 1;
  min-width: 200px;
  overflow: hidden;
  background: #fafafa;
}

.app.dark .preview-panel {
  background: #252526;
}

.divider {
  width: 6px;
  background: #e0e0e0;
  cursor: col-resize;
  transition: background 0.15s ease;
  flex-shrink: 0;
}

.divider:hover,
.divider.resizing {
  background: #2196F3;
}

.app.dark .divider {
  background: #3c3c3c;
}

.app.dark .divider:hover,
.app.dark .divider.resizing {
  background: #0078d4;
}
</style>
