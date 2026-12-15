const path = require('node:path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const mediaService = require('./mediaService');
const sessionService = require('./sessionService');

/*
 * gRPC servers.
 *
 * They bind to loopback only. That is deliberate and it is what keeps the whole
 * thing deployable on one free web service: the host routes a single public
 * PORT, but this process can still listen on 127.0.0.1:50051 and call itself
 * over real gRPC. Nothing internal is exposed to the internet.
 */

const MEDIA_PORT = Number(process.env.GRPC_MEDIA_PORT || 50051);
const SESSIONS_PORT = Number(process.env.GRPC_SESSIONS_PORT || 50052);
const HOST = '127.0.0.1';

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

function bindServer(server, port, label) {
  return new Promise((resolve, reject) => {
    server.bindAsync(`${HOST}:${port}`, grpc.ServerCredentials.createInsecure(), (error, boundPort) => {
      if (error) return reject(new Error(`${label} gRPC server could not bind ${HOST}:${port}: ${error.message}`));
      console.log(`${label} gRPC service listening on ${HOST}:${boundPort}`);
      resolve(boundPort);
    });
  });
}

async function startGrpcServers() {
  const mediaProto = loadProto('media.proto');
  const sessionsProto = loadProto('sessions.proto');

  const mediaServer = new grpc.Server();
  mediaServer.addService(mediaProto.studnt.media.v1.MediaService.service, {
    UploadFile: mediaService.uploadFile,
    GetFileMeta: mediaService.getFileMeta
  });

  const sessionsServer = new grpc.Server();
  sessionsServer.addService(sessionsProto.studnt.sessions.v1.SessionService.service, {
    NotifySessionRequest: sessionService.notifySessionRequest,
    WatchAlerts: sessionService.watchAlerts
  });

  await bindServer(mediaServer, MEDIA_PORT, 'Media');
  await bindServer(sessionsServer, SESSIONS_PORT, 'Sessions');

  return {
    mediaServer,
    sessionsServer,
    stop() {
      mediaServer.tryShutdown(() => {});
      sessionsServer.tryShutdown(() => {});
    }
  };
}

module.exports = { startGrpcServers, MEDIA_PORT, SESSIONS_PORT };
