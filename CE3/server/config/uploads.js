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

// Lightweight signature screening, not a malware scan or complete parser.
function matchesFileSignature(buffer, mime) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || !isAllowedMime(mime)) return false;
  const type = String(mime).toLowerCase();
  const starts = hex => buffer.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  const ascii = (offset, value) => buffer.subarray(offset, offset + value.length).toString('ascii') === value;
  if (type === 'image/png') return starts('89504e470d0a1a0a');
  if (type === 'image/jpeg') return starts('ffd8ff');
  if (type === 'image/gif') return ascii(0, 'GIF87a') || ascii(0, 'GIF89a');
  if (type === 'image/webp') return ascii(0, 'RIFF') && ascii(8, 'WEBP');
  if (type === 'application/pdf') return buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'));
  if (type === 'application/zip' || type.includes('openxmlformats-officedocument')) {
    return starts('504b0304') || starts('504b0506') || starts('504b0708');
  }
  if (type === 'text/plain' || type === 'text/csv') {
    // UTF-16 text is legitimate; otherwise embedded NULs indicate binary data.
    return starts('fffe') || starts('feff') || !buffer.includes(0);
  }
  // Other approved media formats have several valid containers. Preserve
  // compatibility until a real parser/decoder is integrated.
  return true;
}

module.exports = {
  matchesFileSignature,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
  IMAGE_MIMES,
  DOCUMENT_MIMES,
  isAllowedMime,
  kindForMime
};
