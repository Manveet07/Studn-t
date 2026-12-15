// Escape both text and quoted HTML attribute contexts.
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ENTITIES[char]);
}

// Notification links are data from other users. Only navigate within the app.
export function safeNotificationUrl(value, base) {
  if (!value) return null;
  try {
    const origin = new URL(base).origin;
    const url = new URL(value, base);
    if (url.origin !== origin || !['/room.html', '/dashboard.html', '/dashboard'].includes(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}
