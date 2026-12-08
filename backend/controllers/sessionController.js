const Doubt = require('../models/Doubt');
const Session = require('../models/Session');
const sessionClient = require('../grpc/clients');
const { notifyUser } = require('../services/notify');

/*
 * Live co-code sessions.
 *
 * Flow: a helper requests a session on someone else's doubt → the asker is
 * notified (record + gRPC alert; realtime socket and email attach to the same
 * alert in the next phase) → the asker accepts or declines → both join the room
 * at /room.html?session=<id>.
 *
 * Every route below checks membership explicitly. A session is private to its
 * two participants; there is no public listing.
 */

const ACTIVE = Session.ACTIVE_STATUSES;

const MEMBER_FIELDS = 'name username avatar reputationScore';

function populate(session) {
  return session.populate([
    { path: 'asker', select: MEMBER_FIELDS },
    { path: 'requester', select: MEMBER_FIELDS },
    { path: 'doubt', select: 'title status author coCode' }
  ]);
}

// POST /api/doubts/:id/sessions — helper asks for a live session
exports.request = async (req, res, next) => {
  try {
    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) return res.status(404).json({ message: 'Doubt not found.' });

    if (String(doubt.author) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot request a live session on your own doubt.' });
    }

    if (doubt.status === 'resolved') {
      return res.status(409).json({ message: 'This doubt is already resolved.' });
    }

    const existing = await Session.findOne({
      doubt: doubt._id,
      requester: req.user._id,
      status: { $in: ACTIVE }
    });

    if (existing) {
      return res.status(409).json({
        message: 'You already have an open session request for this doubt.',
        session: existing
      });
    }

    const session = await Session.create({
      doubt: doubt._id,
      asker: doubt.author,
      requester: req.user._id,
      note: String(req.body.note || '').slice(0, 300)
    });

    const asker = await require('../models/User').findById(doubt.author);

    const { notification } = await notifyUser({
      recipient: doubt.author,
      type: 'session_request',
      message: `${req.user.name} wants a live co-code session on "${doubt.title}".`,
      link: `/room.html?session=${session.id}`,
      actor: req.user._id,
      relatedDoubt: doubt._id,
      details: [
        `Doubt: "${doubt.title}"`,
        `Requested by: ${req.user.name} (@${req.user.username})`,
        session.note ? `Their note: "${session.note}"` : '',
        `Session ID: ${session.id}`,
        'Accept the request in your dashboard to open the shared room.'
      ],
      ctaLabel: 'Review the session request'
    });

    const joinPath = `/room.html?session=${session.id}`;
    let alert = null;

    try {
      alert = await sessionClient.notifySessionRequest({
        session_id: session.id,
        room_id: session.roomId,
        doubt_id: String(doubt._id),
        doubt_title: doubt.title,
        asker_id: String(doubt.author),
        asker_name: asker ? asker.name : '',
        asker_email: asker ? asker.email : '',
        requester_id: String(req.user._id),
        requester_name: req.user.name,
        note: session.note,
        requested_at: session.createdAt.toISOString(),
        join_path: joinPath
      });
    } catch (error) {
      // The record and in-app notification already exist; a dead alert channel
      // must not fail the request.
      console.warn('Session alert could not be raised over gRPC:', error.message);
    }

    await populate(session);

    res.status(201).json({ session, notification, alert, joinPath });
  } catch (error) {
    next(error);
  }
};

// GET /api/sessions — my sessions, newest first
exports.list = async (req, res, next) => {
  try {
    const filter = { $or: [{ asker: req.user._id }, { requester: req.user._id }] };

    if (req.query.active === 'true') filter.status = { $in: ACTIVE };

    const sessions = await Session.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .populate([
        { path: 'asker', select: MEMBER_FIELDS },
        { path: 'requester', select: MEMBER_FIELDS },
        { path: 'doubt', select: 'title status' }
      ]);

    res.json({ sessions });
  } catch (error) {
    next(error);
  }
};

// GET /api/sessions/:id — room bootstrap, members only
exports.getById = async (req, res, next) => {
  try {
    const session = await Session.findById(req.params.id);

    if (!session) return res.status(404).json({ message: 'Session not found.' });

    if (!session.hasMember(req.user._id)) {
      return res.status(403).json({ message: 'You are not part of this session.' });
    }

    await populate(session);
    res.json({ session });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/sessions/:id — accept, decline, cancel, end
exports.update = async (req, res, next) => {
  try {
    const session = await Session.findById(req.params.id);

    if (!session) return res.status(404).json({ message: 'Session not found.' });

    if (!session.hasMember(req.user._id)) {
      return res.status(403).json({ message: 'You are not part of this session.' });
    }

    const isAsker = String(session.asker) === String(req.user._id);
    const isRequester = String(session.requester) === String(req.user._id);
    const action = String(req.body.action || '');
    const mode = ['chat', 'audio', 'video'].includes(req.body.mode) ? req.body.mode : null;

    switch (action) {
      case 'accept': {
        if (!isAsker) {
          return res.status(403).json({ message: 'Only the student who posted the doubt can accept a live session.' });
        }
        if (session.status !== 'requested') {
          return res.status(409).json({ message: 'This session is no longer waiting for an answer.' });
        }
        session.status = 'accepted';
        session.acceptedAt = new Date();
        if (mode) session.mode = mode;
        await session.save();
        const sessionDoubt = await Doubt.findById(session.doubt).select('title').lean();
        await notifyUser({
            recipient: session.requester,
            type: 'session_accepted',
            message: `${req.user.name} accepted your live session request.`,
            link: `/room.html?session=${session.id}`,
            actor: req.user._id,
            relatedDoubt: session.doubt,
            details: [
              `Doubt: "${sessionDoubt?.title || 'Live session'}"`,
              `Accepted by: ${req.user.name} (@${req.user.username})`,
              `Mode: ${session.mode}`,
              `Session ID: ${session.id}`
            ],
            ctaLabel: 'Join the live room'
          });
        break;
      }
      case 'decline': {
        if (!isAsker) {
          return res.status(403).json({ message: 'Only the student who posted the doubt can decline a live session.' });
        }
        if (session.status !== 'requested') {
          return res.status(409).json({ message: 'This session is no longer waiting for an answer.' });
        }
        session.status = 'declined';
        session.endedAt = new Date();
        session.endedBy = req.user._id;
        await session.save();
        {
          const sessionDoubt = await Doubt.findById(session.doubt).select('title').lean();
          await notifyUser({
              recipient: session.requester,
              type: 'session_declined',
              message: `${req.user.name} declined your live session request.`,
              link: `dashboard.html?doubt=${session.doubt}`,
              actor: req.user._id,
              relatedDoubt: session.doubt,
              details: [
                `Doubt: "${sessionDoubt?.title || 'Live session'}"`,
                'You can still answer the doubt normally or request another session later.'
              ]
            });
        }
        break;
      }
      case 'cancel': {
        if (!isRequester) {
          return res.status(403).json({ message: 'Only the helper who requested the session can cancel it.' });
        }
        if (!ACTIVE.includes(session.status)) {
          return res.status(409).json({ message: 'This session is already closed.' });
        }
        session.status = 'cancelled';
        session.endedAt = new Date();
        session.endedBy = req.user._id;
        await session.save();
        {
          const sessionDoubt = await Doubt.findById(session.doubt).select('title').lean();
          await notifyUser({
              recipient: session.asker,
              type: 'session_cancelled',
              message: `${req.user.name} cancelled the live session request.`,
              link: `dashboard.html?doubt=${session.doubt}`,
              actor: req.user._id,
              relatedDoubt: session.doubt,
              details: [`Doubt: "${sessionDoubt?.title || 'Live session'}"`]
            });
        }
        break;
      }
      case 'end': {
        if (session.status !== 'accepted') {
          return res.status(409).json({ message: 'Only an active session can be ended.' });
        }
        session.status = 'ended';
        session.endedAt = new Date();
        session.endedBy = req.user._id;
        await session.save();
        break;
      }
      case 'mode': {
        if (!mode) return res.status(400).json({ message: 'mode must be chat, audio or video.' });
        if (session.status !== 'accepted') {
          return res.status(409).json({ message: 'Join the session before choosing a mode.' });
        }
        session.mode = mode;
        session.lastActivityAt = new Date();
        await session.save();
        break;
      }
      default:
        return res.status(400).json({ message: 'action must be accept, decline, cancel, end or mode.' });
    }

    await populate(session);
    res.json({ session });
  } catch (error) {
    next(error);
  }
};
