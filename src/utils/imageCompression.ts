const TARGET_DATA_URL_LENGTH = 34_000;
const FALLBACK_DATA_URL_LENGTH = 75_000;
const MAX_DIMENSION = 960;

export async function compressImageFileForFirestore(
  file: File
): Promise<{ ok: true; dataUrl: string; aspectRatio: '16:9' | '4:3' | '3:4' } | { ok: false; error: string }> {
  const isImageByExt = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
  if (!file.type.startsWith('image/') && !isImageByExt) {
    return { ok: false, error: 'Please select a valid image file.' };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    let settled = false;

    const finish = (
      result:
        | { ok: true; dataUrl: string; aspectRatio: '16:9' | '4:3' | '3:4' }
        | { ok: false; error: string }
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timeoutId = window.setTimeout(() => {
      finish({
        ok: false,
        error: `Timed out decoding "${file.name}".`,
      });
    }, 15000);

    img.onload = () => {
      try {
        const naturalWidth = img.naturalWidth || 960;
        const naturalHeight = img.naturalHeight || 720;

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

        const scalePasses = [1, 0.72, 0.5, 0.34, 0.22];
        const qualities = [0.76, 0.6, 0.44, 0.32];
        let bestCandidate = '';

        for (const scaleFactor of scalePasses) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(targetWidth * scaleFactor));
          canvas.height = Math.max(1, Math.round(targetHeight * scaleFactor));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish({ ok: false, error: 'Unable to process image in this browser.' });
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const q of qualities) {
            let dataUrl = canvas.toDataURL('image/webp', q);
            if (!dataUrl.startsWith('data:image/webp;base64,')) {
              dataUrl = canvas.toDataURL('image/jpeg', q);
            }
            if (!bestCandidate || dataUrl.length < bestCandidate.length) {
              bestCandidate = dataUrl;
            }
            if (dataUrl.length <= TARGET_DATA_URL_LENGTH) {
              finish({ ok: true, dataUrl, aspectRatio });
              return;
            }
          }
        }

        if (bestCandidate && bestCandidate.length <= FALLBACK_DATA_URL_LENGTH) {
          finish({ ok: true, dataUrl: bestCandidate, aspectRatio });
          return;
        }

        if (bestCandidate && bestCandidate.length <= 440_000) {
          finish({ ok: true, dataUrl: bestCandidate, aspectRatio });
          return;
        }

        finish({
          ok: false,
          error: 'Image file could not be compressed cleanly. Try another image or an HTTPS image URL.',
        });
      } catch {
        finish({ ok: false, error: 'Failed to process selected image file.' });
      }
    };

    img.onerror = () => {
      finish({ ok: false, error: `Could not read "${file.name}".` });
    };

    img.src = objectUrl;
  });
}
