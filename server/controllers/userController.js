const User = require('../models/User');
const Doubt = require('../models/Doubt');
const Reply = require('../models/Reply');
const ContributionEvent = require('../models/ContributionEvent');

const TIMEFRAME_MS = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000
};

const LEADERBOARD_FIELDS = 'name username reputationScore leaderboardPoints university campus year branch avatar averageRating ratingCount createdAt';

exports.me = (req, res) => res.json({ user: req.user });

exports.updateMe = async (req, res, next) => {
  try {
    const allowed = ['name', 'bio', 'university', 'campus', 'year', 'branch', 'academicSkills', 'nonAcademicSkills', 'avatar'];
    for (const key of allowed) if (req.body[key] !== undefined) req.user[key] = req.body[key];
    await req.user.save();
    res.json({ user: req.user });
  } catch (error) { next(error); }
};

/**
 * GET /api/users/leaderboard?timeframe=all|daily|weekly|monthly&campus=…&limit=50
 *
 * Ranks real accounts from Mongo. Points inside a period come from
 * ContributionEvent timestamps; all-time falls back to the stored
 * leaderboardPoints for accounts older than the event log. Competition ranking
 * (1, 2, 2, 4) keeps ties honest.
 */
exports.leaderboard = async (req, res, next) => {
  try {
    const requested = String(req.query.timeframe || 'all').toLowerCase();
    const timeframe = Object.prototype.hasOwnProperty.call(TIMEFRAME_MS, requested) ? requested : 'all';
    const campus = String(req.query.campus || '').trim();
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
    const since = timeframe === 'all' ? null : new Date(Date.now() - TIMEFRAME_MS[timeframe]);

    const [users, grouped] = await Promise.all([
      User.find({}, LEADERBOARD_FIELDS).lean(),
      ContributionEvent.aggregate([
        ...(since ? [{ $match: { createdAt: { $gte: since } } }] : []),
        {
          $group: {
            _id: '$user',
            points: { $sum: '$points' },
            contributions: {
              $sum: {
                $cond: [
                  { $or: [{ $gt: ['$points', 0] }, { $in: ['$action', ['claim', 'resolve', 'best_answer']] }] },
                  1,
                  0
                ]
              }
            }
          }
        }
      ])
    ]);

    const byUser = new Map(grouped.map((row) => [String(row._id), row]));

    let entries = users.map((user) => {
      const activity = byUser.get(String(user._id));
      const storedPoints = Number(user.leaderboardPoints || 0);
      // All-time uses the stored total (replies award points without an event);
      // a period board sums only the events inside its window.
      const points = timeframe === 'all'
        ? storedPoints
        : (activity ? Number(activity.points || 0) : 0);

      return {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        university: user.university || '',
        campus: user.campus || '',
        year: user.year || '',
        branch: user.branch || '',
        avatar: user.avatar || '',
        reputationScore: user.reputationScore ?? 50,
        leaderboardPoints: storedPoints,
        points,
        contributionsCount: activity ? Number(activity.contributions || 0) : 0,
        averageRating: user.averageRating || 0,
        ratingCount: user.ratingCount || 0,
        createdAt: user.createdAt || 0
      };
    });

    if (campus) {
      const needle = campus.toLowerCase();
      entries = entries.filter((entry) => (
        String(entry.campus).toLowerCase() === needle
        || String(entry.university).toLowerCase() === needle
      ));
    }

    // A period board only makes sense for people who actually did something.
    if (timeframe !== 'all') {
      entries = entries.filter((entry) => entry.points > 0 || entry.contributionsCount > 0);
    }

    entries.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.reputationScore !== a.reputationScore) return b.reputationScore - a.reputationScore;
      if (b.contributionsCount !== a.contributionsCount) return b.contributionsCount - a.contributionsCount;
      return new Date(a.createdAt) - new Date(b.createdAt);
    });

    // Competition ranking 1, 2, 2, 4.
    entries.forEach((entry, index) => {
      if (index === 0) {
        entry.rank = 1;
        return;
      }
      const previous = entries[index - 1];
      const tied = entry.points === previous.points
        && entry.reputationScore === previous.reputationScore
        && entry.contributionsCount === previous.contributionsCount;
      entry.rank = tied ? previous.rank : index + 1;
    });

    return res.json({
      timeframe,
      campus: campus || null,
      totalParticipants: entries.length,
      leaderboard: entries.slice(0, limit)
    });
  } catch (error) { next(error); }
};

/** GET /api/users/:id — public profile plus real stats and recent activity. */
exports.getById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('name username bio avatar reputationScore leaderboardPoints averageRating ratingCount university campus year branch academicSkills nonAcademicSkills createdAt');

    if (!user) return res.status(404).json({ message: 'User not found.' });

    const [asked, solved, solutions, events] = await Promise.all([
      Doubt.countDocuments({ author: user._id }),
      Doubt.countDocuments({ claimedBy: user._id, status: 'resolved' }),
      Reply.countDocuments({ author: user._id }),
      ContributionEvent.find({ user: user._id })
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('doubt', 'title')
        .lean()
    ]);

    const activity = events.map((event) => ({
      action: event.action,
      points: event.points,
      doubtTitle: event.doubt ? event.doubt.title : '',
      doubtId: event.doubt ? String(event.doubt._id) : '',
      createdAt: event.createdAt
    }));

    res.json({
      user,
      stats: { asked, solved, solutions },
      activity
    });
  } catch (error) { next(error); }
};
