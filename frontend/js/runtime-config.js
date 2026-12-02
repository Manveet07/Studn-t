/*
 * Studn't runtime configuration.
 * On localhost the API runs at http://localhost:5000; everywhere else the
 * deployed Render URL is used. Keep the /api suffix on both.
 */
const STUDNT_LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

window.STUDNT_CONFIG = Object.freeze({
  API_BASE_URL: STUDNT_LOCAL_HOSTS.includes(window.location.hostname)
    ? 'http://localhost:5000/api'
    : 'https://studn-t.onrender.com/api'
});
