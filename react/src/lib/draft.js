/*
 * One draft object shared between the React composer and the vanilla submit
 * handler. dashboard.js reads window.__STUDNT_DRAFT__ when it posts a doubt, so
 * the co-code flag and the uploaded attachment ids travel with the request
 * without the legacy form needing to know where they came from.
 */

let state = { coCode: false, attachmentIds: [] };
const listeners = new Set();

function bridge() {
  return {
    coCode: state.coCode,
    attachmentIds: state.attachmentIds.slice(),
    reset: resetDraft
  };
}

function publish() {
  if (typeof window !== 'undefined') window.__STUDNT_DRAFT__ = bridge();
}

export function getDraft() {
  return state;
}

export function setDraft(patch) {
  state = { ...state, ...patch };
  publish();
  listeners.forEach((listener) => listener(state));
}

export function resetDraft() {
  setDraft({ coCode: false, attachmentIds: [] });
}

export function subscribeDraft(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

publish();
