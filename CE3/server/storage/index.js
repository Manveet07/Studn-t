/*
 * Storage seam.
 *
 * Everything above this line only knows saveBuffer(buffer, {mime, originalName})
 * returns {key, url, size}. Swapping to Cloudinary (or S3, or R2) means adding a
 * driver here and selecting it by env — no route, controller or gRPC change.
 */
const local = require('./local');
const gridfs = require('./gridfs');

const driver = process.env.STORAGE_DRIVER || 'local';
const drivers = { local, gridfs };

if (!drivers[driver]) {
  throw new Error(
    `Unknown STORAGE_DRIVER "${driver}". Choose one of: ${Object.keys(drivers).join(', ')}.`
  );
}

const selected = drivers[driver];

module.exports = {
  driver,
  rootPath: selected.ROOT,
  saveBuffer: selected.saveBuffer,
  publicUrlFor: selected.publicUrlFor,
  getFile: selected.getFile
};
