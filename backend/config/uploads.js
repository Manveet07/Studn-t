/*
 * Upload policy in one place so the REST route, the gRPC media service and the
 * frontend validation cannot drift apart.
 *
 * The 10 MB default is not arbitrary: Cloudinary's free plan caps images and
 * raw files at 10 MB, and the browser compresses large photos before upload.
 */
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB || 10) * 1024 * 1024;

const IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif'
];

const DOCUMENT_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/rtf',
  'application/zip',
  'text/csv'
];

const AUDIO_VIDEO_PREFIXES = ['audio/', 'video/'];

function isAllowedMime(mime) {
  const value = String(mime || '').toLowerCase();
  if (!value) return false;
  if (IMAGE_MIMES.includes(value) || DOCUMENT_MIMES.includes(value)) return true;
  if (value === 'text/plain') return true;
  // Source snippets and notes are plain text in practice.
  if (AUDIO_VIDEO_PREFIXES.some(prefix => value.startsWith(prefix))) return true;
  return false;
}

function kindForMime(mime) {
  const value = String(mime || '').toLowerCase();
  if (value.startsWith('image/')) return 'image';
  if (value.startsWith('audio/')) return 'audio';
  if (value.startsWith('video/')) return 'video';
  return 'document';
}

module.exports = {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
  IMAGE_MIMES,
  DOCUMENT_MIMES,
  isAllowedMime,
  kindForMime
};
