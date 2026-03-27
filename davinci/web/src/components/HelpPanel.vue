<script setup lang="ts">
import { ref, computed } from 'vue';
import { helpSections } from '../examples/help';
import { parse } from '../parser/parser';
import { render } from '../renderer/svg';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'load-example', code: string): void;
}>();

const activeIndex = ref(0);
const section = computed(() => helpSections[activeIndex.value]);
const svg = computed(() => {
  if (!section.value) return '';
  const parsed = parse(section.value.code);
  return render(parsed);
});
</script>

<template>
  <div class="help-overlay" @click.self="emit('close')">
    <div class="help-panel">
      <div class="help-header">
        <h2>Davinci DSL Reference</h2>
        <button class="close-btn" @click="emit('close')">✕</button>
      </div>
      <div class="help-body">
        <nav class="help-nav">
          <button
            v-for="(s, i) in helpSections"
            :key="i"
            class="nav-item"
            :class="{ active: i === activeIndex }"
            @click="activeIndex = i"
          >{{ s.title }}</button>
        </nav>
        <div class="help-content">
          <div class="help-code">
            <div class="code-header">
              <span>{{ section?.title }}</span>
              <button class="load-btn" @click="emit('load-example', section?.code ?? ''); emit('close')">Load in Editor</button>
            </div>
            <pre><code>{{ section?.code }}</code></pre>
          </div>
          <div class="help-preview">
            <div class="preview-inner" v-html="svg"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.help-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
}
.help-panel {
  background: #fff;
  border-radius: 12px;
  width: 92vw;
  height: 88vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0,0,0,0.3);
}
.help-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-bottom: 1px solid #e5e7eb;
}
.help-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: #1e40af;
}
.close-btn {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: #666;
  padding: 4px 8px;
  border-radius: 4px;
}
.close-btn:hover { background: #f3f4f6; }
.help-body {
  display: flex;
  flex: 1;
  overflow: hidden;
}
.help-nav {
  width: 200px;
  min-width: 200px;
  border-right: 1px solid #e5e7eb;
  overflow-y: auto;
  padding: 8px;
}
.nav-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 12px;
  border: none;
  background: none;
  border-radius: 6px;
  font-size: 13px;
  font-family: inherit;
  color: #374151;
  cursor: pointer;
}
.nav-item:hover { background: #f3f4f6; }
.nav-item.active { background: #e0e7ff; color: #1e40af; font-weight: 500; }
.help-content {
  flex: 1;
  display: flex;
  overflow: hidden;
}
.help-code {
  width: 45%;
  display: flex;
  flex-direction: column;
  border-right: 1px solid #e5e7eb;
}
.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid #e5e7eb;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}
.load-btn {
  padding: 4px 12px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  color: #1e40af;
}
.load-btn:hover { background: #e0e7ff; }
.help-code pre {
  flex: 1;
  overflow: auto;
  padding: 16px;
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  background: #fafafa;
}
.help-code code {
  font-family: 'SF Mono', 'Fira Code', 'Consolas', monospace;
}
.help-preview {
  flex: 1;
  overflow: auto;
  padding: 16px;
  background: #fafafa;
}
.help-preview .preview-inner {
  display: flex;
  justify-content: center;
}
.help-preview :deep(svg) {
  max-width: 100%;
  height: auto;
}
</style>
