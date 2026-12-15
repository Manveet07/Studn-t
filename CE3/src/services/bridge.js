/*
 * Shared client helpers used by the React application and room components.
 */

import { api, apiRequest, getToken, setToken } from './api.js';
import * as store from '../utils/store.js';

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
  const base = String(import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api`).replace(/\/$/, '');
  return base.replace(/\/api$/, '');
}

/** Absolute URL for an attachment that the API stores as a root path. */
export function fileUrl(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${apiOrigin()}${url.startsWith('/') ? url : `/${url}`}`;
}
