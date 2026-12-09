export async function processImageDataUrl(
  sourceDataUrl: string,
  format: 'webp' | 'jpg',
  quality = 0.82,
  maxDimension = 2048,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      // Drawing onto a fresh canvas strips 100% of EXIF/GPS metadata automatically
      ctx.drawImage(img, 0, 0, width, height);
      const mime = format === 'webp' ? 'image/webp' : 'image/jpeg';
      resolve(canvas.toDataURL(mime, quality));
    };
    img.onerror = () => reject(new Error('Failed to decode source image'));
    img.src = sourceDataUrl;
  });
}
