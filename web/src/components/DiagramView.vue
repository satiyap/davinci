<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';

const props = defineProps<{
  svg: string;
  zoom: number;
}>();

const emit = defineEmits<{
  (e: 'line-click', line: number): void;
  (e: 'update:zoom', value: number): void;
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const isDragging = ref(false);
const hasDragged = ref(false);
const dragStart = ref({ x: 0, y: 0 });
const scrollStart = ref({ x: 0, y: 0 });

const scaledStyle = computed(() => ({
  transform: `scale(${props.zoom})`,
  transformOrigin: 'top left',
}));

const startDrag = (e: MouseEvent) => {
  if (!containerRef.value) return;
  isDragging.value = true;
  hasDragged.value = false;
  dragStart.value = { x: e.clientX, y: e.clientY };
  scrollStart.value = {
    x: containerRef.value.scrollLeft,
    y: containerRef.value.scrollTop,
  };
  containerRef.value.style.cursor = 'grabbing';
};

const onDrag = (e: MouseEvent) => {
  if (!isDragging.value || !containerRef.value) return;
  const dx = e.clientX - dragStart.value.x;
  const dy = e.clientY - dragStart.value.y;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasDragged.value = true;
  containerRef.value.scrollLeft = scrollStart.value.x - dx;
  containerRef.value.scrollTop = scrollStart.value.y - dy;
};

const endDrag = () => {
  isDragging.value = false;
  if (containerRef.value) containerRef.value.style.cursor = 'grab';
};

const handleClick = (e: MouseEvent) => {
  if (hasDragged.value) return;
  const target = (e.target as Element).closest('[data-line]');
  if (target) {
    const line = parseInt(target.getAttribute('data-line')!);
    if (!isNaN(line)) emit('line-click', line);
  }
};

// Cmd/Ctrl + scroll wheel zoom
const handleWheel = (e: WheelEvent) => {
  if (!e.metaKey && !e.ctrlKey) return;
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  const newZoom = Math.min(3, Math.max(0.25, props.zoom + delta));
  emit('update:zoom', Math.round(newZoom * 100) / 100);
};

onMounted(() => {
  containerRef.value?.addEventListener('wheel', handleWheel, { passive: false });
});

onUnmounted(() => {
  containerRef.value?.removeEventListener('wheel', handleWheel);
});
</script>

<template>
  <div
    ref="containerRef"
    class="diagram-container"
    @mousedown="startDrag"
    @mousemove="onDrag"
    @mouseup="endDrag"
    @mouseleave="endDrag"
    @click="handleClick"
  >
    <div class="diagram-content" :style="scaledStyle">
      <div v-html="svg" class="svg-wrapper"></div>
    </div>
  </div>
</template>

<style scoped>
.diagram-container {
  width: 100%;
  height: 100%;
  overflow: auto;
  cursor: grab;
  user-select: none;
}

.diagram-content {
  display: inline-block;
  min-width: 100%;
  min-height: 100%;
}

.svg-wrapper {
  display: inline-block;
}

.svg-wrapper :deep(svg) {
  display: block;
}
</style>
