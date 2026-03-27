import DOMPurify from 'dompurify';

export function useExport() {
  const downloadSvg = (svgString: string, filename: string = 'sequence-diagram.svg'): void => {
    const sanitized = DOMPurify.sanitize(svgString, { USE_PROFILES: { svg: true } });
    const blob = new Blob([sanitized], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadPng = async (
    svgString: string,
    filename: string = 'sequence-diagram.png',
    scale: number = 2
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      const sanitized = DOMPurify.sanitize(svgString, { USE_PROFILES: { svg: true } });

      // Parse SVG to get dimensions
      const parser = new DOMParser();
      const svgDoc = parser.parseFromString(sanitized, 'image/svg+xml');
      const svgElement = svgDoc.documentElement;
      const width = parseInt(svgElement.getAttribute('width') || '800', 10);
      const height = parseInt(svgElement.getAttribute('height') || '600', 10);

      // Create canvas
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }

      // Create image from SVG
      const img = new Image();
      const svgBlob = new Blob([sanitized], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      img.onload = () => {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);

        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error('Could not create PNG blob'));
            return;
          }

          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(link.href);
          resolve();
        }, 'image/png');
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not load SVG image'));
      };

      img.src = url;
    });
  };

  const copySvgToClipboard = async (svgString: string): Promise<boolean> => {
    const sanitized = DOMPurify.sanitize(svgString, { USE_PROFILES: { svg: true } });
    try {
      await navigator.clipboard.writeText(sanitized);
      return true;
    } catch {
      return false;
    }
  };

  const copyPngToClipboard = async (svgString: string, scale: number = 2): Promise<boolean> => {
    return new Promise((resolve) => {
      const sanitized = DOMPurify.sanitize(svgString, { USE_PROFILES: { svg: true } });

      const parser = new DOMParser();
      const svgDoc = parser.parseFromString(sanitized, 'image/svg+xml');
      const svgElement = svgDoc.documentElement;
      const width = parseInt(svgElement.getAttribute('width') || '800', 10);
      const height = parseInt(svgElement.getAttribute('height') || '600', 10);

      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        resolve(false);
        return;
      }

      const img = new Image();
      const svgBlob = new Blob([sanitized], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      img.onload = async () => {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);

        try {
          const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
          if (blob) {
            await navigator.clipboard.write([
              new ClipboardItem({ 'image/png': blob })
            ]);
            resolve(true);
          } else {
            resolve(false);
          }
        } catch {
          resolve(false);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(false);
      };

      img.src = url;
    });
  };

  return {
    downloadSvg,
    downloadPng,
    copySvgToClipboard,
    copyPngToClipboard,
  };
}
