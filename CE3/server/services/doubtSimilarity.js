/*
 * Duplicate doubt detection.
 *
 * Before a doubt is posted the dashboard asks the API "is this already asked?".
 * This module is the pure scoring half: no database, no Express, so it can be
 * reasoned about and tested on its own. The controller supplies recent doubts
 * as candidates and folds the scores into its response.
 *
 * Title wording is the deciding signal. Two doubts that only share a broad tag
 * ("Programming/DSA") or a platform word ("java") are not duplicates, so the tag
 * score only refines a match that already shares a real topic word.
 */

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'can', 'do', 'does',
  'for', 'from', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'me', 'my',
  'of', 'on', 'or', 'please', 'so', 'that', 'the', 'their', 'then', 'there',
  'these', 'this', 'to', 'was', 'we', 'what', 'when', 'where', 'which', 'who',
  'why', 'will', 'with', 'would', 'you', 'your', 'explain', 'help', 'need',
  'doubt', 'question', 'problem', 'could', 'should', 'about', 'give', 'want'
]);

// Words that say nothing about the topic on their own: sharing only these is
// not enough to suggest an existing doubt.
const WEAK_TITLE_TOKENS = new Set([
  'java', 'python', 'cpp', 'c', 'javascript', 'js', 'react', 'node', 'code',
  'coding', 'program', 'programming', 'implementation', 'implement', 'error',
  'errors', 'output', 'answer', 'example', 'using', 'use', 'issue', 'wrong',
  'works', 'working', 'difference', 'between', 'versus', 'vs', 'concept',
  'basics', 'basic', 'simple', 'understanding', 'understand', 'stuck'
]);

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stemToken(token) {
  // Plural folding: "trees" and "tree", "graphs" and "graph" are the same word.
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenize(value) {
  return new Set(
    normalize(value)
      .replace(/[^a-z0-9+#\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
      .map(stemToken)
  );
}

function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let shared = 0;
  a.forEach((item) => { if (b.has(item)) shared += 1; });
  return shared / (a.size + b.size - shared);
}

/**
 * Similarity of a draft against one existing doubt, 0..1.
 * `draft` and `candidate` both look like { title, tags }.
 */
function scoreSimilarity(draft, candidate) {
  const draftTitle = normalize(draft.title);
  const candidateTitle = normalize(candidate.title);

  if (draftTitle && draftTitle === candidateTitle) return 1;
  if (!draftTitle || !candidateTitle) return 0;

  const draftWords = tokenize(draftTitle);
  const candidateWords = tokenize(candidateTitle);

  // "binary search tree insertion" vs "insertion in binary search trees" shares
  // no exact substring, but a re-used phrase is a strong hint.
  const containsPhrase = Boolean(
    draftTitle.length >= 8 && candidateTitle.length >= 8
    && (candidateTitle.includes(draftTitle) || draftTitle.includes(candidateTitle))
  );

  const sharedTokens = [...draftWords].filter((token) => candidateWords.has(token));
  const hasStrongSharedWord = sharedTokens.some((token) => !WEAK_TITLE_TOKENS.has(token));

  // No topic word in common: a shared tag or a shared "java"/"error" is noise,
  // so do not suggest this doubt at all.
  if (!hasStrongSharedWord) {
    return containsPhrase ? 0.6 : 0;
  }

  const titleScore = jaccard(draftWords, candidateWords);

  const draftTags = new Set((draft.tags || []).map(normalize).filter(Boolean));
  const candidateTags = new Set((candidate.tags || []).map(normalize).filter(Boolean));
  const tagScore = jaccard(draftTags, candidateTags);

  return Math.min(1, titleScore * 0.85 + tagScore * 0.15 + (containsPhrase ? 0.15 : 0));
}

/**
 * Rank candidates against a draft, newest first for equal scores.
 * Returns [{ ...candidate, similarity }] above `threshold` (0..1), capped at `limit`.
 */
function findSimilarDoubts(draft, candidates, { threshold = 0.28, limit = 5 } = {}) {
  return (candidates || [])
    .map((candidate) => ({
      ...candidate,
      similarity: scoreSimilarity(draft, candidate)
    }))
    .filter((candidate) => candidate.similarity >= threshold)
    .sort((a, b) => {
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    })
    .slice(0, limit);
}

module.exports = { scoreSimilarity, findSimilarDoubts, tokenize };
