import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from '../utils/lz-string';

export function useUrlShare() {
  const encodeToUrl = (code: string): string => {
    const compressed = compressToEncodedURIComponent(code);
    const url = new URL(window.location.href);
    url.hash = compressed;
    return url.toString();
  };

  const decodeFromUrl = (): string | null => {
    const hash = window.location.hash.slice(1);
    if (!hash) return null;

    try {
      const decompressed = decompressFromEncodedURIComponent(hash);
      return decompressed;
    } catch {
      return null;
    }
  };

  const copyUrlToClipboard = async (code: string): Promise<boolean> => {
    const url = encodeToUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = url;
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        return true;
      } catch {
        return false;
      } finally {
        document.body.removeChild(textArea);
      }
    }
  };

  const updateUrlHash = (code: string): void => {
    const compressed = compressToEncodedURIComponent(code);
    window.history.replaceState(null, '', `#${compressed}`);
  };

  return {
    encodeToUrl,
    decodeFromUrl,
    copyUrlToClipboard,
    updateUrlHash,
  };
}
