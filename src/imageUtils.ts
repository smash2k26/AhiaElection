/**
 * Reads an uploaded image file and resizes/compresses it to a compact Data URL
 * so it stores cleanly inside Firestore documents without hitting document size limits.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 320,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
      return;
    }

    // Small SVGs can be stored verbatim as data URLs to keep crisp vector lines
    if (file.type === 'image/svg+xml' && file.size <= 60 * 1024) {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the SVG file.'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const src = String(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Preserve transparency for PNG/WebP election signs & symbols
        const preferAlpha = file.type === 'image/png' || file.type === 'image/webp';
        let output = preferAlpha
          ? canvas.toDataURL('image/webp', quality)
          : canvas.toDataURL('image/jpeg', quality);

        // Fallback if WebP isn't supported or file is still large
        if (output.length > 140 * 1024) {
          output = canvas.toDataURL('image/jpeg', 0.76);
        }
        resolve(output);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
