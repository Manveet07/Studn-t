/* ============================================================
   leaderboardService.js — Core Leaderboard Engine & Service
   
   Flow:
   User action -> backend validates action -> create contribution event
   -> calculate points -> update user stats -> calculate ranking -> return leaderboard.

   Single source of truth for all ranking & score calculations.
   Competition ranking algorithm: 1, 2, 2, 4
   Timeframe date filtering: all-time, daily, weekly, monthly
   Dependencies: store.js, models.js
   ============================================================ */

import * as store from '../utils/store.js';
import { api } from './api.js';
import { createReputationEvent, getRepDelta, REPUTATION_RULES } from '../utils/models.js';

// Timeframe duration constants in milliseconds
export const TIMEFRAMES = {
  ALL: 'all',
  MONTHLY: 'monthly',
  WEEKLY: 'weekly',
  DAILY: 'daily',
};

const DURATION_MS = {
  [TIMEFRAMES.DAILY]: 24 * 60 * 60 * 1000,
  [TIMEFRAMES.WEEKLY]: 7 * 24 * 60 * 60 * 1000,
  [TIMEFRAMES.MONTHLY]: 30 * 24 * 60 * 60 * 1000,
  [TIMEFRAMES.ALL]: Infinity,
};

/**
 * Validate and record a reputation / contribution event.
 * Idempotent: rejects duplicate point awards for unique actions.
 * 
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.action - 'claim' | 'resolve' | 'best_answer' | 'rate_1'..'rate_5' | 'reply_liked' | 'reply_disliked'
 * @param {string} [params.doubtId]
 * @param {string} [params.replyId]
 * @param {number} [params.rating]
 * @param {Object} [params.metadata]
 * @returns {{ success: boolean, event?: Object, user?: Object, error?: string }}
 */
export function recordContributionEvent({ userId, action, doubtId = null, replyId = null, rating = null, metadata = {} }) {
  if (!userId) {
    return { success: false, error: 'User ID is required.' };
  }

  const user = store.getUserById(userId);
  if (!user) {
    return { success: false, error: `User ${userId} not found.` };
  }

  // Idempotency check for single-occurrence events
  const isUniqueAction = ['claim', 'resolve', 'best_answer'].includes(action) || action.startsWith('rate_');
  if (isUniqueAction && store.hasDuplicateEvent(userId, action, { doubtId, replyId })) {
    return { success: false, error: `Duplicate action: ${action} points already awarded.` };
  }

  // Calculate points delta using the official scoring rules
  const pointsDelta = getRepDelta(action, rating);
  if (pointsDelta === 0 && !action.startsWith('rate_')) {
    return { success: false, error: `Invalid action: ${action}` };
  }

  // Create immutable auditable event
  const event = createReputationEvent({
    userId,
    action,
    points: pointsDelta,
    doubtId,
    replyId,
    rating,
    metadata,
  });

  // Persist event in store
  store.addEvent(event);

  // Update user stats
  // reputationScore clamped strictly [0, 100], seeds at 50
  const currentRep = user.reputationScore !== undefined ? user.reputationScore : 50;
  const newReputation = Math.max(0, Math.min(100, currentRep + pointsDelta));

  // leaderboardPoints uncapped contribution score
  const currentPoints = user.leaderboardPoints || 0;
  const newPoints = currentPoints + pointsDelta;

  const updatedUser = store.updateUser(userId, {
    reputationScore: newReputation,
    leaderboardPoints: newPoints,
  });

  return {
    success: true,
    event,
    user: updatedUser,
  };
}

/**
 * Get the timestamp window for a given timeframe filter.
 */
export function getTimeframeWindow(timeframe = TIMEFRAMES.ALL) {
  const now = Date.now();
  const duration = DURATION_MS[timeframe] || Infinity;
  const startTime = duration === Infinity ? 0 : now - duration;
  return { startTime, endTime: now };
}

/**
 * Calculate competition ranks for a sorted list of users.
 * Standard Competition Ranking (1, 2, 2, 4):
 * Items that tie get the same rank, and a gap is left in subsequent rankings.
 * 
 * Sort order:
 * 1. points DESC
 * 2. reputationScore DESC
 * 3. contributionsCount DESC
 */
export function assignCompetitionRanks(rankedUsers) {
  return rankedUsers.map((item, index) => {
    if (index === 0) {
      item.rank = 1;
      return item;
    }

    const prev = rankedUsers[index - 1];
    const isTied =
      item.points === prev.points &&
      item.reputationScore === prev.reputationScore &&
      item.contributionsCount === prev.contributionsCount;

    if (isTied) {
      item.rank = prev.rank;
    } else {
      // Competition ranking: rank is 1 + total items ahead
      item.rank = index + 1;
    }

    return item;
  });
}

/**
 * Query the leaderboard.
 * 
 * @param {Object} options
 * @param {'all'|'weekly'|'monthly'|'daily'} [options.timeframe='all']
 * @param {string} [options.campus] - Optional campus filter
 * @param {number} [options.limit=50] - Number of ranked entries to return
 * @returns {Object} Leaderboard payload
 */
/**
 * Query the leaderboard from the API (not localStorage), reshaped for the UI.
 * The backend owns ranking, period windows and the campus filter so a fresh
 * browser sees the same board as everyone else.
 */
export async function getLeaderboard({ timeframe = TIMEFRAMES.ALL, campus = null, limit = 50 } = {}) {
  const data = await api.getLeaderboard({ timeframe, campus: campus || '', limit });

  const rankings = (data.leaderboard || []).map((user, index) => ({
    userId: user.id || user._id || user.userId,
    name: user.name || 'Student',
    username: user.username || '',
    university: user.university || '',
    campus: user.campus || '',
    year: user.year || '',
    branch: user.branch || '',
    bio: user.bio || '',
    avatar: user.avatar || null,
    reputationScore: user.reputationScore !== undefined ? user.reputationScore : 50,
    points: user.points !== undefined ? user.points : (user.leaderboardPoints || 0),
    contributionsCount: user.contributionsCount || 0,
    rank: user.rank || index + 1,
    createdAt: user.createdAt ? new Date(user.createdAt).getTime() : 0,
  }));

  return {
    timeframe,
    campusFilter: campus || null,
    totalParticipants: data.totalParticipants !== undefined ? data.totalParticipants : rankings.length,
    podium: {
      first: rankings[0] || null,
      second: rankings[1] || null,
      third: rankings[2] || null,
    },
    rankings,
    generatedAt: Date.now(),
  };
}

/**
 * Get current user's personal rank & stats on the leaderboard.
 */
export async function getCurrentUserRank(userId, timeframe = TIMEFRAMES.ALL) {
  if (!userId) return null;
  const board = await getLeaderboard({ timeframe, limit: 100 });
  const entry = board.rankings.find((r) => r.userId === userId);
  return entry || null;
}
