const STORAGE_KEY = 'sequence-diagram-code';
const THEME_KEY = 'sequence-diagram-theme';

export function useStorage() {
  const loadCode = (): string => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  };

  const saveCode = (code: string): void => {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Storage not available
    }
  };

  const loadTheme = (): string => {
    try {
      return localStorage.getItem(THEME_KEY) || 'default';
    } catch {
      return 'default';
    }
  };

  const saveTheme = (theme: string): void => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage not available
    }
  };

  return {
    loadCode,
    saveCode,
    loadTheme,
    saveTheme,
  };
}

export function useAutoSave(_code: () => string) {
  const { saveCode } = useStorage();

  // Debounced save
  let saveTimeout: ReturnType<typeof setTimeout> | null = null;

  const debouncedSave = (value: string) => {
    if (saveTimeout) {
      clearTimeout(saveTimeout);
    }
    saveTimeout = setTimeout(() => {
      saveCode(value);
    }, 500);
  };

  return {
    debouncedSave,
  };
}
