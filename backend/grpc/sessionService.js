/*
 * SessionService implementation.
 *
 * NotifySessionRequest is the one place a live-session alert is raised. It fans
 * the alert out to every connected WatchAlerts stream and reports how many got
 * it, so callers can log delivery without owning the subscriber list.
 */

const subscribers = new Set();

function notifySessionRequest(call, callback) {
  const alert = call.request || {};
  let deliveredCount = 0;

  for (const stream of subscribers) {
    try {
      stream.write(alert);
      deliveredCount += 1;
    } catch (_error) {
      subscribers.delete(stream);
    }
  }

  callback(null, {
    accepted: true,
    delivered_count: deliveredCount,
    acknowledged_at: new Date().toISOString()
  });
}

function watchAlerts(call) {
  subscribers.add(call);
  const remove = () => subscribers.delete(call);
  call.on('cancelled', remove);
  call.on('error', remove);
  call.on('end', remove);
  call.on('close', remove);
}

module.exports = { notifySessionRequest, watchAlerts, subscriberCount: () => subscribers.size };
