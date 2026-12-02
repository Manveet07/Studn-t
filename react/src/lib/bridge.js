/*
 * bridge.js — the only module that knows the legacy app exists.
 *
 * It re-exports the existing API client and store so React islands share the
 * exact same token, base URL, error handling and localStorage keys as the
 * vanilla pages. Nothing here re-implements product logic.
 */

import { api, apiRequest, getToken, setToken } from '../../../frontend/js/api.js';
import * as store from '../../../frontend/js/store.js';

export { api, apiRequest, getToken, setToken, store };

/** The signed-in user as the rest of the app sees them, or null. */
export function currentUser() {
  try {
    return store.getCurrentUser();
  } catch (_error) {
    return null;
  }
}

/** True when a page script has a JWT, which is what the API actually needs. */
export function isSignedIn() {
  return Boolean(getToken());
}

/** Page identification, so an island only activates where it belongs. */
export function currentPage() {
  return window.location.pathname.split('/').pop() || 'index.html';
}

/** The API origin, used to turn stored attachment paths into absolute URLs. */
export function apiOrigin() {
  const base = String(
    window.STUDNT_CONFIG?.API_BASE_URL || 'http://localhost:5000/api'
  ).replace(/\/$/, '');
  return base.replace(/\/api$/, '');
}

/** Absolute URL for an attachment that the API stores as a root path. */
export function fileUrl(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${apiOrigin()}${url.startsWith('/') ? url : `/${url}`}`;
}
