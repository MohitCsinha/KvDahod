const MAX_DATA_URL_LENGTH = 90_000;
const MAX_DIMENSION = 960;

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
          targetWidth = Math.round(targetWidth * scale);
          targetHeight = Math.round(targetHeight * scale);
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ ok: false, error: 'Unable to process image in this browser.' });
          return;
        }
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const qualities = [0.8, 0.68, 0.56, 0.44, 0.34];
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
            URL.revokeObjectURL(objectUrl);
            resolve({ ok: true, dataUrl, aspectRatio });
            return;
          }
        }

        // Second pass with smaller dimensions if image is very detailed
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = Math.round(targetWidth * 0.65);
        smallCanvas.height = Math.round(targetHeight * 0.65);
        const smallCtx = smallCanvas.getContext('2d');
        if (smallCtx) {
          smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
          for (const q of [0.58, 0.42]) {
            const fallbackUrl = smallCanvas.toDataURL('image/jpeg', q);
            if (fallbackUrl.length <= MAX_DATA_URL_LENGTH) {
              URL.revokeObjectURL(objectUrl);
              resolve({ ok: true, dataUrl: fallbackUrl, aspectRatio });
              return;
            }
          }
        }

        URL.revokeObjectURL(objectUrl);
        resolve({
          ok: false,
          error: 'Image file is too large even after compression. Use a smaller photo or an HTTPS image URL.',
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
