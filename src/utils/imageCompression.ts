const MAX_DATA_URL_LENGTH = 75_000;
const MAX_DIMENSION = 1080;

export async function compressImageFileForFirestore(
  file: File
): Promise<{ ok: true; dataUrl: string; aspectRatio: '16:9' | '4:3' | '3:4' } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please select a valid image file (JPEG, PNG, or WebP).' };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalWidth = img.naturalWidth || 1200;
        const naturalHeight = img.naturalHeight || 900;

        const ratio = naturalWidth / naturalHeight;
        let aspectRatio: '16:9' | '4:3' | '3:4' = '4:3';
        if (ratio < 0.9) {
          aspectRatio = '3:4';
        } else if (ratio > 1.55) {
          aspectRatio = '16:9';
        }

        let targetWidth = naturalWidth;
        let targetHeight = naturalHeight;
        if (Math.max(targetWidth, targetHeight) > MAX_DIMENSION) {
          const scale = MAX_DIMENSION / Math.max(targetWidth, targetHeight);
          targetWidth = Math.max(1, Math.round(targetWidth * scale));
          targetHeight = Math.max(1, Math.round(targetHeight * scale));
        }

        const scalePasses = [1, 0.72, 0.5, 0.35, 0.25];
        const qualities = [0.82, 0.68, 0.54, 0.4, 0.28];

        for (const scaleFactor of scalePasses) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(targetWidth * scaleFactor));
          canvas.height = Math.max(1, Math.round(targetHeight * scaleFactor));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            resolve({ ok: false, error: 'Unable to process image in this browser.' });
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const q of qualities) {
            const dataUrl = canvas.toDataURL('image/jpeg', q);
            if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
              URL.revokeObjectURL(objectUrl);
              resolve({ ok: true, dataUrl, aspectRatio });
              return;
            }
          }
        }

        URL.revokeObjectURL(objectUrl);
        resolve({
          ok: false,
          error: 'Image file could not be compressed cleanly. Try another image or an HTTPS image URL.',
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ ok: false, error: 'Failed to process selected image file.' });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ ok: false, error: 'Could not read the selected image file.' });
    };

    img.src = objectUrl;
  });
}
