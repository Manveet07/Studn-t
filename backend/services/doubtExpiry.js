const Doubt = require('../models/Doubt');
const Reply = require('../models/Reply');
const { notifyUser } = require('./notify');

/*
 * Very old, unanswered doubts should not sit in the pool forever pretending
 * someone is working on them. A sweep moves open/claimed doubts with no replies
 * at all to status `expired` once they pass DOUBT_EXPIRY_DAYS (default 14).
 *
 * "Unanswered" means zero replies, so a doubt with a conversation stays put even
 * while unresolved. The author can reopen an expired doubt at any time.
 */

const DEFAULT_EXPIRY_DAYS = 14;
const SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

function expiryDays() {
  const raw = Number(process.env.DOUBT_EXPIRY_DAYS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_EXPIRY_DAYS;
}

function sweepThrottleMs() {
  const minutes = Number(process.env.DOUBT_EXPIRY_SWEEP_MINUTES);
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : 60) * 60 * 1000;
}

function shortTitle(title) {
  const value = String(title || 'Untitled doubt');
  return value.length > 70 ? `${value.slice(0, 67)}...` : value;
}

/** One sweep. Returns how many doubts were expired. */
async function expireStaleDoubts({ now = new Date() } = {}) {
  const cutoff = new Date(now.getTime() - expiryDays() * 24 * 60 * 60 * 1000);

  const candidates = await Doubt.find({
    status: { $in: ['open', 'claimed'] },
    createdAt: { $lt: cutoff }
  })
    .select('_id author title')
    .limit(500);

  let expired = 0;

  for (const candidate of candidates) {
    // A doubt with any answer is not "unanswered", even if it was never resolved.
    if (await Reply.exists({ doubt: candidate._id })) continue;

    const updated = await Doubt.findOneAndUpdate(
      { _id: candidate._id, status: { $in: ['open', 'claimed'] } },
      { $set: { status: 'expired', expiredAt: now } },
      { new: true }
    );

    if (!updated) continue;
    expired += 1;

    try {
      await notifyUser({
        recipient: updated.author,
        type: 'expired',
        message: `Your doubt "${shortTitle(updated.title)}" expired without an answer. You can reopen it from your dashboard.`,
        link: `dashboard.html?doubt=${updated._id}`,
        relatedDoubt: updated._id
      });
    } catch (error) {
      console.warn(`[doubts] could not notify about expired doubt ${updated._id}:`, error.message);
    }
  }

  return expired;
}

let lastRun = 0;
let running = false;

/**
 * Run the sweep at most once per DOUBT_EXPIRY_SWEEP_MINUTES. Safe to call from
 * read paths: it never throws and overlapping calls are ignored.
 */
async function maybeExpireStaleDoubts({ force = false } = {}) {
  if (running) return 0;
  if (!force && Date.now() - lastRun < sweepThrottleMs()) return 0;

  running = true;
  try {
    const count = await expireStaleDoubts();
    lastRun = Date.now();
    if (count > 0) console.log(`[doubts] expired ${count} stale unanswered doubt(s)`);
    return count;
  } catch (error) {
    lastRun = Date.now();
    console.warn('[doubts] expiry sweep failed:', error.message);
    return 0;
  } finally {
    running = false;
  }
}

/** Start the periodic sweep. Returns the timer so a caller can stop it. */
function startDoubtExpiryJob() {
  maybeExpireStaleDoubts({ force: true });
  const timer = setInterval(() => { maybeExpireStaleDoubts({ force: true }); }, SWEEP_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = {
  expireStaleDoubts,
  maybeExpireStaleDoubts,
  startDoubtExpiryJob,
  expiryDays
};
