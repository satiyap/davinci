import { ref, computed, watch } from 'vue';
import {
  parseDiagram,
  renderDiagram,
  type DiagramModel,
} from '@davinci/engine';

export function useParser(initialCode: string = '') {
  const code = ref(initialCode);
  const model = ref<DiagramModel | null>(null);

  const doParse = () => {
    model.value = parseDiagram(code.value);
  };

  // Initial parse
  doParse();

  // Watch for code changes
  watch(code, doParse);

  const hasErrors = computed(() => {
    return model.value ? model.value.diagnostics.some((d) => d.severity === 'error') : false;
  });

  const errors = computed(() => {
    return model.value?.diagnostics ?? [];
  });

  const svg = computed(() => {
    return model.value ? renderDiagram(model.value, 'default') : '';
  });

  return {
    code,
    model,
    parseResult: model, // back-compat alias for legacy consumers
    svg,
    hasErrors,
    errors,
  };
}