const Session = require('../models/Session');
const RoomEvent = require('../models/RoomEvent');

/*
 * Room transport for a live co-code session.
 *
 * GET  /api/sessions/:id/events?since=<seq>  — everything after <seq>, plus the
 *                                              session snapshot the room needs.
 * POST /api/sessions/:id/events              — append one event.
 *
 * The sequence number is taken from an atomic $inc on the session document, so
 * two people writing at the same moment can never collide on the same seq.
 * Only the two participants can read or write, and only while the session is
 * accepted.
 */

const MAX_EVENT_BYTES = 24 * 1024;
const MAX_BATCH = 300;

const ALLOWED_TYPES = new Set(['chat', 'code']);

function snapshot(session) {
  return {
    id: session.id,
    status: session.status,
    eventSeq: session.eventSeq || 0,
    endedAt: session.endedAt
  };
}

async function loadMembership(req, res) {
  const session = await Session.findById(req.params.id);

  if (!session) {
    res.status(404).json({ message: 'Session not found.' });
    return null;
  }

  if (!session.hasMember(req.user._id)) {
    res.status(403).json({ message: 'You are not part of this session.' });
    return null;
  }

  return session;
}

// GET /api/sessions/:id/events
exports.listEvents = async (req, res, next) => {
  try {
    const session = await loadMembership(req, res);
    if (!session) return;

    const since = Math.max(0, Number.parseInt(req.query.since, 10) || 0);

    const events = await RoomEvent.find({ session: session._id, seq: { $gt: since } })
      .sort({ seq: 1 })
      .limit(MAX_BATCH)
      .populate('actor', 'name username');

    if (events.length) {
      session.lastActivityAt = new Date();
      await session.save();
    }

    res.json({
      events,
      session: snapshot(session),
      // Tells the client whether it is caught up or should poll again at once.
      more: events.length === MAX_BATCH
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/sessions/:id/events
exports.postEvent = async (req, res, next) => {
  try {
    const session = await loadMembership(req, res);
    if (!session) return;

    if (session.status !== 'accepted') {
      return res.status(409).json({ message: 'This session is not live yet.' });
    }

    const type = String(req.body.type || '');

    if (!ALLOWED_TYPES.has(type)) {
      return res.status(400).json({ message: `type must be one of: ${[...ALLOWED_TYPES].join(', ')}.` });
    }

    const payload = req.body.payload === undefined ? {} : req.body.payload;

    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return res.status(400).json({ message: 'payload must be an object.' });
    }

    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_EVENT_BYTES) {
      return res.status(413).json({ message: 'That message is too large for the room.' });
    }

    const bumped = await Session.findOneAndUpdate(
      { _id: session._id, status: 'accepted' },
      { $inc: { eventSeq: 1 }, $set: { lastActivityAt: new Date() } },
      { new: true, select: 'eventSeq' }
    );

    if (!bumped) return res.status(409).json({ message: 'This session is no longer live.' });

    const event = await RoomEvent.create({
      session: session._id,
      seq: bumped.eventSeq,
      type,
      actor: req.user._id,
      payload
    });

    await event.populate('actor', 'name username');

    res.status(201).json({ event });
  } catch (error) {
    if (error && error.code === 11000) {
      // Two writes raced on the same seq; the client simply retries the poll.
      return res.status(409).json({ message: 'Room is busy, try again.' });
    }
    next(error);
  }
};
