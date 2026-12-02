const path = require('node:path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

/*
 * gRPC clients used by Express controllers. Same process, same machine: the
 * API talks to its own loopback services over gRPC instead of calling the
 * implementation directly, so the RPC boundary is real and can be moved out
 * to a separate worker later without touching the routes.
 */

const MEDIA_ADDRESS = process.env.GRPC_MEDIA_ADDRESS || `127.0.0.1:${process.env.GRPC_MEDIA_PORT || 50051}`;
const SESSIONS_ADDRESS = process.env.GRPC_SESSIONS_ADDRESS || `127.0.0.1:${process.env.GRPC_SESSIONS_PORT || 50052}`;

const LOADER_OPTIONS = {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
};

function loadProto(file) {
  return grpc.loadPackageDefinition(
    protoLoader.loadSync(path.join(__dirname, '..', 'proto', file), LOADER_OPTIONS)
  );
}

const mediaProto = loadProto('media.proto');
const sessionsProto = loadProto('sessions.proto');

const media = new mediaProto.studnt.media.v1.MediaService(
  MEDIA_ADDRESS,
  grpc.credentials.createInsecure(),
  { 'grpc.max_send_message_length': 16 * 1024 * 1024 }
);

const sessions = new sessionsProto.studnt.sessions.v1.SessionService(
  SESSIONS_ADDRESS,
  grpc.credentials.createInsecure()
);

const CHUNK_BYTES = 64 * 1024;

/** Stream a buffer through the client-streaming UploadFile RPC. */
function uploadFile({ buffer, filename, mime, ownerId }) {
  return new Promise((resolve, reject) => {
    const call = media.uploadFile((error, response) => {
      if (error) return reject(new Error(error.details || 'Media service rejected the upload.'));
      resolve(response);
    });

    call.on('error', (error) => reject(new Error(error.details || 'Media service unavailable.')));

    let offset = 0;

    function writeNext() {
      while (offset < buffer.length) {
        const end = Math.min(offset + CHUNK_BYTES, buffer.length);
        const piece = buffer.subarray(offset, end);
        offset = end;

        const frame = {
          data: piece,
          filename: filename || '',
          mime: mime || '',
          owner_id: ownerId || '',
          last: offset >= buffer.length
        };

        if (!call.write(frame)) {
          call.once('drain', writeNext);
          return;
        }
      }
      call.end();
    }

    writeNext();
  });
}

/** Raise a live-session alert through the unary NotifySessionRequest RPC. */
function notifySessionRequest(alert) {
  return new Promise((resolve, reject) => {
    sessions.notifySessionRequest(alert, (error, response) => {
      if (error) return reject(new Error(error.details || 'Session service unavailable.'));
      resolve(response);
    });
  });
}

/** Subscribe to the alert stream. Returns the call so it can be cancelled. */
function watchAlerts(onAlert, label = 'api') {
  const call = sessions.watchAlerts({ subscriber: label });
  call.on('data', onAlert);
  call.on('error', () => {});
  return call;
}

module.exports = { media, sessions, uploadFile, notifySessionRequest, watchAlerts };
