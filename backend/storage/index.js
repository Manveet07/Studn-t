/*
 * Storage seam.
 *
 * Everything above this line only knows saveBuffer(buffer, {mime, originalName})
 * returns {key, url, size}. Swapping to Cloudinary (or S3, or R2) means adding a
 * driver here and selecting it by env — no route, controller or gRPC change.
 */
const local = require('./local');

const driver = process.env.STORAGE_DRIVER || 'local';

if (driver !== 'local') {
  throw new Error(
    `Unknown STORAGE_DRIVER "${driver}". Only "local" is implemented; add a driver in backend/storage/.`
  );
}

module.exports = {
  driver,
  rootPath: local.ROOT,
  saveBuffer: local.saveBuffer,
  publicUrlFor: local.publicUrlFor
};
