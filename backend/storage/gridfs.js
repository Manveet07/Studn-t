const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const mongoose = require('mongoose');

const BUCKET_NAME = process.env.GRIDFS_BUCKET_NAME || 'uploads';

function getBucket() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB is not connected; GridFS is unavailable.');
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

function publicUrlFor(key) {
  const base = String(
    process.env.PUBLIC_BASE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://localhost:${process.env.PORT || 5000}`
  ).replace(/\/$/, '');
  return `${base}/uploads/${encodeURIComponent(key)}`;
}

async function saveBuffer(buffer, { mime, originalName } = {}) {
  const id = new mongoose.Types.ObjectId();
  const upload = getBucket().openUploadStreamWithId(
    id,
    String(originalName || 'upload').replace(/[\\/]/g, '_').slice(0, 255),
    { metadata: { mime: String(mime || 'application/octet-stream') } }
  );

  await pipeline(Readable.from([buffer]), upload);

  return {
    key: id.toHexString(),
    url: publicUrlFor(id.toHexString()),
    size: buffer.length
  };
}

async function getFile(key) {
  if (!/^[a-f\d]{24}$/i.test(String(key || ''))) return null;

  const id = new mongoose.Types.ObjectId(key);
  const bucket = getBucket();
  const file = await bucket.find({ _id: id }).next();
  if (!file) return null;

  return {
    stream: bucket.openDownloadStream(id),
    mime: file.metadata && file.metadata.mime
      ? file.metadata.mime
      : 'application/octet-stream',
    size: file.length
  };
}

module.exports = { saveBuffer, publicUrlFor, getFile };
