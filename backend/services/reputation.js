/*
 * Decay-weighted reputation.
 *
 * The browser algorithm (frontend/js/algorithms/reputationScore.js) has always
 * described this formula, but the server only ever applied flat points. This is
 * the same calculation on the server so the number users see is the one the
 * backend actually stores.
 *
 *   weight = decayFactor ^ (age in ratings, newest = 0)
 *   reputation = previous * 0.4 + decayedAverage(0..100) * 0.6
 */

const DEFAULT_DECAY = 0.7;
const BLEND_FACTOR = 0.6;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * @param {number} previousReputation current score (0..100, seeds at 50)
 * @param {Array<{rating:number, at:Date|number}>} history ratings received
 * @param {number} decayFactor older ratings fade by this factor (0..1)
 */
function decayedReputation(previousReputation, history = [], decayFactor = DEFAULT_DECAY) {
  const previous = Number.isFinite(Number(previousReputation)) ? Number(previousReputation) : 50;
  const ratings = (Array.isArray(history) ? history : [])
    .map((entry) => ({
      rating: Number(entry && entry.rating),
      at: entry && entry.at ? new Date(entry.at).getTime() : 0
    }))
    .filter((entry) => Number.isFinite(entry.rating) && entry.rating >= 1 && entry.rating <= 5)
    .sort((a, b) => a.at - b.at);

  if (ratings.length === 0) return clamp(previous, 0, 100);

  let weightedSum = 0;
  let weightTotal = 0;

  ratings.forEach((entry, index) => {
    const weight = Math.pow(decayFactor, ratings.length - 1 - index);
    const normalized = clamp((entry.rating - 1) / 4, 0, 1);
    weightedSum += normalized * weight;
    weightTotal += weight;
  });

  const weightedAverage = weightTotal > 0 ? weightedSum / weightTotal : 0;
  const next = previous * (1 - BLEND_FACTOR) + weightedAverage * 100 * BLEND_FACTOR;
  return clamp(Math.round(next), 0, 100);
}

module.exports = { decayedReputation, DEFAULT_DECAY };
