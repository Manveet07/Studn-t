const grpc = require('@grpc/grpc-js');
const { MAX_UPLOAD_BYTES, isAllowedMime, kindForMime, matchesFileSignature } = require('../config/uploads');
const storage = require('../storage');

/*
 * MediaService implementation.
 *
 * The upload arrives as a stream of chunks. We only hold the bytes in memory
 * until the client says it is done, then hand one buffer to the storage driver.
 * A size or MIME violation aborts the stream with INVALID_ARGUMENT rather than
 * writing a file the API would later have to clean up.
 */

function uploadFile(call, callback) {
  const chunks = [];
  let declaredMime = '';
  let declaredName = '';
  let size = 0;
  let settled = false;

  function fail(message) {
    if (settled) return;
    settled = true;
    callback({ code: grpc.status.INVALID_ARGUMENT, message });
  }

  call.on('data', (chunk) => {
    if (settled) return;

    if (!declaredMime && chunk.mime) declaredMime = chunk.mime;
    if (!declaredName && chunk.filename) declaredName = chunk.filename;

    const piece = chunk.data || Buffer.alloc(0);
    size += piece.length;

    if (size > MAX_UPLOAD_BYTES) {
      fail(`File exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
      return;
    }

    if (piece.length) chunks.push(piece);
  });

  call.on('error', () => {
    settled = true;
  });

  call.on('end', async () => {
    if (settled) return;
    settled = true;

    try {
      if (!size) return callback({ code: grpc.status.INVALID_ARGUMENT, message: 'File is empty.' });
      if (!isAllowedMime(declaredMime)) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: `Unsupported file type: ${declaredMime || 'unknown'}.`
        });
      }

      const buffer = Buffer.concat(chunks, size);
      if (!matchesFileSignature(buffer, declaredMime)) {
        return callback({ code: grpc.status.INVALID_ARGUMENT, message: 'File content does not match its declared type.' });
      }
      const stored = await storage.saveBuffer(buffer, { mime: declaredMime, originalName: declaredName });

      callback(null, {
        url: stored.url,
        storage_key: stored.key,
        size: stored.size,
        mime: declaredMime,
        kind: kindForMime(declaredMime)
      });
    } catch (error) {
      console.error('MediaService upload failed:', error.message);
      callback({ code: grpc.status.INTERNAL, message: 'Could not store the uploaded file.' });
    }
  });
}

function getFileMeta(call, callback) {
  callback(null, { storage_key: String(call.request.storage_key || ''), size: 0, exists: false });
}

module.exports = { uploadFile, getFileMeta };
