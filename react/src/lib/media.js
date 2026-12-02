/* Client-side media rules. Kept in one place so the composer and the camera
 * panel apply exactly the same limits the API enforces. */

export const MAX_ATTACHMENTS = 4;
export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.85;

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 102.4) / 10} KB`;
  return `${Math.round(n / 104857.6) / 10} MB`;
}

export function isImage(file) {
  return Boolean(file && file.type && file.type.startsWith('image/'));
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be read.'));
    img.src = url;
  });
}

/*
 * Photos off a phone are routinely 4–8 MB. Downscaling to 1600px keeps a
 * screenshot readable and keeps every upload inside the 10 MB API cap.
 */
export async function prepareImage(file) {
  if (!isImage(file) || file.type === 'image/gif') return file;

  const url = URL.createObjectURL(file);

  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
    if (scale === 1 && file.size < 900 * 1024) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) return file;

    const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
  } catch (_error) {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Snapshot the current camera frame as an uploadable JPEG. */
export function captureFrame(video) {
  const width = video.videoWidth;
  const height = video.videoHeight;

  if (!width || !height) throw new Error('The camera is not ready yet.');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(video, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('The photo could not be captured.'));
        resolve(new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9
    );
  });
}
