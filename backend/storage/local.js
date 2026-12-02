const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

/*
 * Local disk driver — the zero-signup default.
 *
 * Files land in backend/uploads/<year>/<month>/<uuid>.<ext> and are served by
 * Express at /uploads/...  It needs no account, no card and no network, which
 * is what makes every other feature demoable today. On a host with an ephemeral
 * filesystem this directory is not durable — that is the one job a remote driver
 * (Cloudinary/S3) takes over by replacing saveBuffer in storage/index.js.
 */
const ROOT = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', 'uploads');

const EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/rtf': '.rtf',
  'application/zip': '.zip',
  'text/csv': '.csv',
  'text/plain': '.txt'
};

function extensionFor(mime, originalName = '') {
  const mapped = EXTENSIONS[String(mime).toLowerCase()];
  if (mapped) return mapped;
  const fromName = path.extname(String(originalName)).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(fromName) ? fromName : '.bin';
}

function publicUrlFor(key) {
  const base = String(process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 5000}`)
    .replace(/\/$/, '');
  return `${base}/uploads/${key}`;
}

async function saveBuffer(buffer, { mime, originalName } = {}) {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const folder = `${now.getUTCFullYear()}/${month}`;
  const key = `${folder}/${crypto.randomUUID()}${extensionFor(mime, originalName)}`;

  await fs.mkdir(path.join(ROOT, folder), { recursive: true });
  await fs.writeFile(path.join(ROOT, key), buffer);

  return { key, url: publicUrlFor(key), size: buffer.length };
}

module.exports = { ROOT, saveBuffer, publicUrlFor };
