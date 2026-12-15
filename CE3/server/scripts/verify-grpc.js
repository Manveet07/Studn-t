/*
 * Verify the gRPC layer over a real connection.
 *
 *   npm run verify:grpc
 *
 * Requires the API to be running (it hosts both gRPC servers). This talks to
 * them as an external client would: it does not call the handlers directly, so
 * a passing run proves the protos, ports, and streaming wiring are correct.
 */
const clients = require('../grpc/clients');

const SAMPLE = Buffer.from(
  'Studn\'t media service round-trip check.\n' +
  'This file was uploaded through the client-streaming UploadFile RPC.\n'
);

async function main() {
  let rejectedMismatch = false;
  try {
    await clients.uploadFile({ buffer: SAMPLE, filename: 'mismatch.png', mime: 'image/png', ownerId: 'verify-grpc' });
  } catch (error) {
    rejectedMismatch = /does not match/.test(error.message);
  }
  if (!rejectedMismatch) throw new Error('gRPC accepted a mismatched image.');

  const stored = await clients.uploadFile({
    buffer: SAMPLE,
    filename: 'grpc-check.txt',
    mime: 'text/plain',
    ownerId: 'verify-grpc'
  });
  const fileResponse = await fetch(stored.url);
  const downloaded = Buffer.from(await fileResponse.arrayBuffer());
  const fileRoundTrip = fileResponse.ok && downloaded.equals(SAMPLE);

  const alerts = [];
  const stream = clients.watchAlerts((alert) => alerts.push(alert), 'verify-grpc');

  await new Promise((resolve) => setTimeout(resolve, 300));

  const ack = await clients.notifySessionRequest({
    session_id: 'verify-session',
    room_id: 'verify-room',
    doubt_id: 'verify-doubt',
    doubt_title: 'gRPC verification',
    requester_name: 'verify-grpc',
    requested_at: new Date().toISOString(),
    join_path: '/room.html?session=verify-session'
  });

  await new Promise((resolve) => setTimeout(resolve, 300));
  stream.cancel();

  // int64 fields arrive as strings (proto-loader longs: 'String'), so compare numerically.
  const ok = Boolean(stored.url) &&
    Number(stored.size) === SAMPLE.length &&
    fileRoundTrip &&
    ack.accepted &&
    alerts.length === 1;

  console.log(JSON.stringify({
    media: { url: stored.url, size: String(stored.size), kind: stored.kind, retrieved: fileRoundTrip },
    sessions: { accepted: ack.accepted, delivered: String(ack.delivered_count), streamedAlerts: alerts.length },
    ok
  }, null, 2));

  process.exit(ok ? 0 : 1);
}

main().catch((error) => {
  console.error('gRPC verification failed:', error.message);
  process.exit(1);
});
