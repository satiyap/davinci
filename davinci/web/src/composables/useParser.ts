import { ref, computed, watch } from 'vue';
import type { ParseResult } from '../types';
import { parse } from '../parser/parser';

export function useParser(initialCode: string = '') {
  const code = ref(initialCode);
  const parseResult = ref<ParseResult | null>(null);

  const doParse = () => {
    parseResult.value = parse(code.value);
  };

  // Initial parse
  doParse();

  // Watch for code changes
  watch(code, doParse);

  const hasErrors = computed(() => {
    return parseResult.value ? parseResult.value.errors.length > 0 : false;
  });

  const errors = computed(() => {
    return parseResult.value?.errors || [];
  });

  return {
    code,
    parseResult,
    hasErrors,
    errors,
  };
}
