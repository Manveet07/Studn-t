
const Doubt = require('../models/Doubt');
const Reply = require('../models/Reply');
const User = require('../models/User');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const ContributionEvent = require('../models/ContributionEvent');
const { notifyUser } = require('../services/notify');
const { findSimilarDoubts } = require('../services/doubtSimilarity');
const { decayedReputation } = require('../services/reputation');
const { maybeExpireStaleDoubts } = require('../services/doubtExpiry');

function doubtLink(id) {
  return `dashboard.html?doubt=${id}`;
}

function shortTitle(title) {
  const value = String(title || 'Untitled doubt');
  return value.length > 70 ? `${value.slice(0, 67)}...` : value;
}

// A notification is a side effect: a mail or database hiccup must never undo a
// claim, answer or resolution that already happened.
async function safeNotify(payload) {
  try {
    await notifyUser(payload);
  } catch (error) {
    console.warn('Could not create notification:', error.message);
  }
}

// Helper: create a contribution event and update user scores
async function awardContribution({
  userId,
  action,
  points,
  doubtId
}) {
  const event = await ContributionEvent.create({
    user: userId,
    action,
    points,
    doubt: doubtId
  });

  await User.findByIdAndUpdate(userId, {
    $inc: { leaderboardPoints: points },
    $max: { reputationScore: 0 }
  });

  const user = await User.findById(userId);

  if (user) {
    user.reputationScore = Math.max(
      0,
      Math.min(100, (user.reputationScore || 0) + points)
    );
    await user.save();
  }

  return event;
}

// GET doubts
exports.list = async (req, res, next) => {
  try {
    // Cheap, throttled sweep: old unanswered doubts are expired before the pool
    // is rendered, so nobody has to wait for the periodic job.
    await maybeExpireStaleDoubts();

    const filter = {};

    if (
      req.query.status &&
      ['open', 'claimed', 'resolved', 'closed', 'expired'].includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    if (req.query.mine === 'true') {
      const auth = req.headers.authorization || '';
      const token = auth.replace(/^Bearer\s+/, '');

      if (!token) {
        return res.status(401).json({
          message: 'Sign in to view your doubts.'
        });
      }

      const payload = jwt.verify(token, process.env.JWT_SECRET);
      filter.author = payload.userId;
    }

    const doubts = await Doubt.find(filter)
      .populate('author', 'name username avatar reputationScore')
      .populate('claimedBy', 'name username')
      .populate('attachments')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({ doubts });
  } catch (error) {
    next(error);
  }
};

// CREATE doubt
exports.create = async (req, res, next) => {
  try {
    const {
      title,
      description,
      course,
      category,
      tags,
      urgency,
      coCode
    } = req.body;

    if (!title || String(title).trim().length < 5) {
      return res.status(400).json({
        message: 'Title must be at least 5 characters.'
      });
    }

    // Attachments are uploaded first (POST /api/uploads) and linked here, so a
    // failed upload can never leave a doubt pointing at half a file set.
    const attachmentIds = Array.isArray(req.body.attachmentIds)
      ? req.body.attachmentIds.slice(0, 10)
      : [];

    if (attachmentIds.length) {
      const Attachment = require('../models/Attachment');
      const owned = await Attachment.countDocuments({
        _id: { $in: attachmentIds },
        owner: req.user._id
      });

      if (owned !== attachmentIds.length) {
        return res.status(403).json({
          message: 'You can only attach files you uploaded.'
        });
      }
    }

    const doubt = await Doubt.create({
      author: req.user._id,
      title,
      description,
      course,
      category,
      tags,
      urgency: ['low', 'medium', 'high', 'critical'].includes(urgency)
        ? urgency
        : 'medium',
      coCode: coCode === true || coCode === 'true',
      attachments: attachmentIds
    });

    if (attachmentIds.length) {
      const Attachment = require('../models/Attachment');
      await Attachment.updateMany(
        { _id: { $in: attachmentIds }, owner: req.user._id },
        { $set: { doubt: doubt._id } }
      );
    }

    await doubt.populate(
      'author',
      'name username avatar reputationScore'
    );
    await doubt.populate('attachments');

    res.status(201).json({ doubt });
  } catch (error) {
    next(error);
  }
};

// GET one doubt and its replies
exports.getById = async (req, res, next) => {
  try {
    const doubt = await Doubt.findByIdAndUpdate(
      req.params.id,
      { $inc: { views: 1 } },
      { new: true }
    )
      .populate('author', 'name username avatar reputationScore')
      .populate('claimedBy', 'name username')
      .populate('attachments');

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    const replies = await Reply.find({ doubt: doubt._id })
      .populate('author', 'name username avatar reputationScore')
      .populate('attachments')
      .sort({ isBestAnswer: -1, createdAt: 1 });

    res.json({ doubt, replies });
  } catch (error) {
    next(error);
  }
};

// UPDATE doubt
exports.update = async (req, res, next) => {
  try {
    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({
        message: 'Only the author can edit this doubt.'
      });
    }

    for (const key of [
      'title',
      'description',
      'course',
      'category',
      'tags',
      'urgency',
      'coCode'
    ]) {
      if (req.body[key] !== undefined) {
        doubt[key] = req.body[key];
      }
    }

    await doubt.save();
    res.json({ doubt });
  } catch (error) {
    next(error);
  }
};

// CLAIM doubt: +5 points to the helper
exports.claim = async (req, res, next) => {
  try {
    let doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    if (String(doubt.author) === String(req.user._id)) {
      return res.status(400).json({
        message: 'You cannot claim your own doubt.'
      });
    }

    if (doubt.status !== 'open') {
      return res.status(409).json({
        message: 'This doubt is no longer open.'
      });
    }

    doubt = await Doubt.findOneAndUpdate(
      { _id: doubt._id, status: 'open' },
      { $set: { status: 'claimed', claimedBy: req.user._id, claimedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!doubt) return res.status(409).json({ message: 'This doubt is no longer open.' });

    const event = await awardContribution({
      userId: req.user._id,
      action: 'claim',
      points: 5,
      doubtId: doubt._id
    });

    await safeNotify({
      recipient: doubt.author,
      actor: req.user._id,
      type: 'claim',
      message: `${req.user.name} claimed your doubt "${shortTitle(doubt.title)}".`,
      link: doubtLink(doubt._id),
      relatedDoubt: doubt._id
    });

    res.json({ doubt, event });
  } catch (error) {
    next(error);
  }
};

// ADD reply
exports.addReply = async (req, res, next) => {
  try {
    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    const kind = req.body.kind === 'code' ? 'code' : 'text';
    const text = String(req.body.text || '').trim();
    const code = kind === 'code' ? String(req.body.code || '').trim() : '';

    if (kind === 'text' && !text) {
      return res.status(400).json({
        message: 'Reply text is required.'
      });
    }

    if (kind === 'code' && !code) {
      return res.status(400).json({
        message: 'A code answer needs the solution code.'
      });
    }

    if (code.length > 20000) {
      return res.status(400).json({
        message: 'Code answer is too long (20,000 characters max).'
      });
    }

    const attachmentIds = Array.isArray(req.body.attachmentIds)
      ? req.body.attachmentIds.slice(0, 10)
      : [];

    if (attachmentIds.length) {
      const Attachment = require('../models/Attachment');
      const owned = await Attachment.countDocuments({
        _id: { $in: attachmentIds },
        owner: req.user._id
      });

      if (owned !== attachmentIds.length) {
        return res.status(403).json({
          message: 'You can only attach files you uploaded.'
        });
      }
    }

    const reply = await Reply.create({
      doubt: doubt._id,
      author: req.user._id,
      kind,
      text,
      code,
      language: kind === 'code' ? String(req.body.language || '').slice(0, 30) : '',
      attachments: attachmentIds
    });

    await reply.populate(
      'author',
      'name username avatar reputationScore'
    );

    if (String(doubt.author) !== String(req.user._id)) {
      await safeNotify({
        recipient: doubt.author,
        actor: req.user._id,
        type: 'reply',
        message: `${req.user.name} replied to your doubt "${shortTitle(doubt.title)}".`,
        link: doubtLink(doubt._id),
        relatedDoubt: doubt._id
      });
    }

    res.status(201).json({ reply });
  } catch (error) {
    next(error);
  }
};

// RESOLVE doubt: +10 points to the assigned helper
exports.resolve = async (req, res, next) => {
  try {
    let doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({
        message: 'Only the author can resolve this doubt.'
      });
    }

    if (doubt.status !== 'claimed') {
      return res.status(409).json({
        message: 'Only a claimed doubt can be resolved.'
      });
    }

    if (!doubt.claimedBy) {
      return res.status(409).json({
        message: 'This doubt has no assigned helper.'
      });
    }

    doubt = await Doubt.findOneAndUpdate(
      { _id: doubt._id, status: 'claimed', claimedBy: doubt.claimedBy },
      { $set: { status: 'resolved', resolvedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!doubt) return res.status(409).json({ message: 'This doubt changed before resolution.' });

    const event = await awardContribution({
      userId: doubt.claimedBy,
      action: 'resolve',
      points: 10,
      doubtId: doubt._id
    });

    await safeNotify({
      recipient: doubt.claimedBy,
      actor: req.user._id,
      type: 'resolve',
      message: `${req.user.name} accepted your answer on "${shortTitle(doubt.title)}".`,
      link: doubtLink(doubt._id),
      relatedDoubt: doubt._id
    });

    res.json({ doubt, event });
  } catch (error) {
    next(error);
  }
};

// RATE helper
exports.rateHelper = async (req, res, next) => {
  try {
    const rating = Number(req.body.rating);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({
        message: 'Rating must be an integer from 1 to 5.'
      });
    }

    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({
        message: 'Doubt not found.'
      });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({
        message: 'Only the doubt author can rate the helper.'
      });
    }

    if (!doubt.claimedBy) {
      return res.status(409).json({
        message: 'This doubt has no assigned helper to rate.'
      });
    }

    if (String(doubt.claimedBy) === String(req.user._id)) {
      return res.status(400).json({
        message: 'You cannot rate yourself.'
      });
    }

    if (doubt.ratingGiven !== undefined && doubt.ratingGiven !== null) {
      return res.status(409).json({
        message: 'This doubt has already been rated.'
      });
    }

    const helper = await User.findById(doubt.claimedBy);

    if (!helper) {
      return res.status(404).json({
        message: 'Helper not found.'
      });
    }

    doubt.ratingGiven = rating;
    doubt.ratingBy = req.user._id;
    await doubt.save();

    const previousCount = Number(helper.ratingCount || 0);
    const previousAverage = Number(helper.averageRating || 0);

    helper.ratingCount = previousCount + 1;
    helper.averageRating = Number(
      (
        (previousAverage * previousCount + rating) /
        helper.ratingCount
      ).toFixed(2)
    );

    // Reputation is decay-weighted: recent ratings matter more than old ones.
    helper.ratingHistory = [...(helper.ratingHistory || []), { rating, at: new Date() }].slice(-50);
    helper.reputationScore = decayedReputation(helper.reputationScore, helper.ratingHistory);

    await helper.save();

    await safeNotify({
      recipient: helper._id,
      actor: req.user._id,
      type: 'rate',
      message: `${req.user.name} gave you ${rating}★ for helping with "${shortTitle(doubt.title)}".`,
      link: doubtLink(doubt._id),
      relatedDoubt: doubt._id
    });

    res.json({
      message: 'Rating saved.',
      rating,
      helper: {
        id: helper.id,
        username: helper.username,
        averageRating: helper.averageRating,
        ratingCount: helper.ratingCount
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/doubts/similar?title=…&tags=a,b&exclude=id
 *
 * Duplicate detection used by the post-doubt form. Declared before `/ :id` so
 * "similar" is never read as a doubt id.
 */
exports.similar = async (req, res, next) => {
  try {
    const title = String(req.query.title || '').trim();
    const tags = String(req.query.tags || '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (title.length < 3 && tags.length === 0) {
      return res.json({ similar: [] });
    }

    const filter = { status: { $in: ['open', 'claimed', 'resolved', 'closed'] } };
    const exclude = String(req.query.exclude || '').trim();
    if (exclude && mongoose.isValidObjectId(exclude)) {
      filter._id = { $ne: exclude };
    }

    // The pool is capped at 100 anyway; 300 recent doubts is enough history to
    // catch repeats without loading the whole collection.
    const candidates = await Doubt.find(filter)
      .select('title description tags status createdAt')
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();

    const similar = findSimilarDoubts({ title, tags }, candidates, { threshold: 0.28, limit: 5 })
      .map((candidate) => ({
        id: candidate._id.toString(),
        title: candidate.title,
        description: String(candidate.description || '').slice(0, 160),
        tags: candidate.tags || [],
        status: candidate.status,
        createdAt: candidate.createdAt,
        similarity: Math.round(candidate.similarity * 100)
      }));

    res.json({ similar });
  } catch (error) {
    next(error);
  }
};

/** DELETE /api/doubts/:id — the author removes their own doubt and its replies. */
exports.remove = async (req, res, next) => {
  try {
    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({ message: 'Doubt not found.' });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the author can delete this doubt.' });
    }

    const Attachment = require('../models/Attachment');
    await Promise.all([
      Reply.deleteMany({ doubt: doubt._id }),
      Attachment.updateMany({ doubt: doubt._id }, { $set: { doubt: null } })
    ]);
    await Doubt.deleteOne({ _id: doubt._id });

    res.json({ message: 'Doubt deleted.', deletedId: String(doubt._id) });
  } catch (error) {
    next(error);
  }
};

/** POST /api/doubts/:id/reopen — the author reopens a resolved/closed/expired doubt. */
exports.reopen = async (req, res, next) => {
  try {
    const doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({ message: 'Doubt not found.' });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the author can reopen this doubt.' });
    }

    if (!['resolved', 'closed', 'expired'].includes(doubt.status)) {
      return res.status(409).json({ message: 'Only a resolved, closed or expired doubt can be reopened.' });
    }

    const previousHelper = doubt.claimedBy;

    doubt.status = 'open';
    doubt.claimedBy = null;
    doubt.claimedAt = null;
    doubt.resolvedAt = null;
    doubt.closedAt = null;
    doubt.closedReason = '';
    doubt.expiredAt = null;
    // The old rating belongs to the old helper; whomever answers next can be
    // rated for the new round.
    doubt.ratingGiven = null;
    doubt.ratingBy = null;
    doubt.reopenedAt = new Date();
    doubt.reopenCount = Number(doubt.reopenCount || 0) + 1;
    await doubt.save();

    if (previousHelper) {
      await safeNotify({
        recipient: previousHelper,
        actor: req.user._id,
        type: 'reopened',
        message: `${req.user.name} reopened "${shortTitle(doubt.title)}" for more answers.`,
        link: doubtLink(doubt._id),
        relatedDoubt: doubt._id
      });
    }

    res.json({ doubt });
  } catch (error) {
    next(error);
  }
};

/** POST /api/doubts/:id/release — a helper cancels their own claim. */
exports.releaseClaim = async (req, res, next) => {
  try {
    let doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({ message: 'Doubt not found.' });
    }

    if (doubt.status !== 'claimed') {
      return res.status(409).json({ message: 'This doubt is not currently claimed.' });
    }

    if (!doubt.claimedBy || String(doubt.claimedBy) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the helper who claimed this doubt can cancel the claim.' });
    }

    doubt = await Doubt.findOneAndUpdate(
      { _id: doubt._id, status: 'claimed', claimedBy: req.user._id },
      { $set: { status: 'open', claimedBy: null, claimedAt: null } },
      { new: true, runValidators: true }
    );
    if (!doubt) return res.status(409).json({ message: 'This claim changed before release.' });

    // The claim points go back with the claim; reputation never goes below 0.
    await awardContribution({
      userId: req.user._id,
      action: 'claim_cancelled',
      points: -5,
      doubtId: doubt._id
    });

    await safeNotify({
      recipient: doubt.author,
      actor: req.user._id,
      type: 'claim_cancelled',
      message: `${req.user.name} cancelled their claim on "${shortTitle(doubt.title)}". It is back in the pool.`,
      link: doubtLink(doubt._id),
      relatedDoubt: doubt._id
    });

    res.json({ doubt });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/doubts/:id/close — the author closes a doubt because they found the
 * answer elsewhere. Unlike resolving, this awards no points to anyone.
 */
exports.close = async (req, res, next) => {
  try {
    let doubt = await Doubt.findById(req.params.id);

    if (!doubt) {
      return res.status(404).json({ message: 'Doubt not found.' });
    }

    if (String(doubt.author) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the author can close this doubt.' });
    }

    if (!['open', 'claimed'].includes(doubt.status)) {
      return res.status(409).json({ message: 'Only an open or claimed doubt can be closed.' });
    }

    const reason = String(req.body.reason || '').trim().slice(0, 300);
    const previousHelper = doubt.claimedBy;

    doubt = await Doubt.findOneAndUpdate(
      { _id: doubt._id, status: doubt.status, claimedBy: previousHelper },
      { $set: { status: 'closed', closedAt: new Date(), closedReason: reason, claimedBy: null, claimedAt: null } },
      { new: true, runValidators: true }
    );
    if (!doubt) return res.status(409).json({ message: 'This doubt changed before closure.' });

    if (previousHelper) {
      await safeNotify({
        recipient: previousHelper,
        actor: req.user._id,
        type: 'closed',
        message: `${req.user.name} closed "${shortTitle(doubt.title)}" without accepting an answer${reason ? `: ${reason}` : '.'}`,
        link: doubtLink(doubt._id),
        relatedDoubt: doubt._id
      });
    }

    res.json({ doubt });
  } catch (error) {
    next(error);
  }
};
