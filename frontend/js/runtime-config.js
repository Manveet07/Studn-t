/*
 * Studn't runtime configuration.
 * Netlify proxies /api and /uploads to the Render API in production. This
 * keeps browser API requests same-origin while local development stays direct.
 */
const STUDNT_LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

window.STUDNT_CONFIG = Object.freeze({
  API_BASE_URL: STUDNT_LOCAL_HOSTS.includes(window.location.hostname)
    ? 'http://localhost:5000/api'
    : `${window.location.origin}/api`
});
