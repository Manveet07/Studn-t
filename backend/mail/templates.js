/*
 * Notification email rendering.
 *
 * Plain text is the source of truth (it is what the console driver prints and
 * what every mail client can read); the HTML is a small styled wrapper around
 * the same words, so the two can never disagree.
 */

const TYPE_COPY = {
  session_request: { title: 'Live session request', icon: '🎧' },
  session_accepted: { title: 'Your session was accepted', icon: '✅' },
  reply: { title: 'New reply to your doubt', icon: '💬' },
  claim: { title: 'Someone claimed your doubt', icon: '🎯' },
  resolve: { title: 'Your answer was accepted', icon: '🏆' },
  rate: { title: 'You were rated', icon: '⭐' },
  best_answer: { title: 'Your answer was marked best', icon: '🏆' },
  like: { title: 'Your answer was upvoted', icon: '👍' },
  general: { title: 'Studn\'t notification', icon: '🔔' }
};

function frontendUrl() {
  const explicit = String(process.env.FRONTEND_URL || '').trim();
  const origin = String(process.env.FRONTEND_ORIGIN || '').split(',')[0].trim();
  return (explicit || origin || 'http://127.0.0.1:5500').replace(/\/$/, '');
}

/** Turn a stored notification link (relative or absolute) into a clickable URL. */
function absoluteLink(link) {
  const value = String(link || '').trim();
  if (!value) return frontendUrl() + '/dashboard.html';
  if (/^https?:\/\//i.test(value)) return value;
  return `${frontendUrl()}/${value.replace(/^\//, '')}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildNotificationEmail({ recipientName, type, message, link }) {
  const copy = TYPE_COPY[type] || TYPE_COPY.general;
  const url = absoluteLink(link);
  const name = String(recipientName || 'there').split(' ')[0];

  const text = [
    `Hi ${name},`,
    '',
    message,
    '',
    `Open it: ${url}`,
    '',
    "— Studn't",
    'You receive this because someone interacted with your doubts or answers.'
  ].join('\n');

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;background:#07101f;padding:28px;color:#c8d6e5">
    <div style="max-width:520px;margin:0 auto;background:#0b1424;border:1px solid rgba(56,189,248,.18);border-radius:14px;padding:24px">
      <div style="font-size:12px;letter-spacing:.14em;color:#38bdf8;text-transform:uppercase">Studn't</div>
      <h1 style="font-size:18px;color:#eaf2fb;margin:10px 0 4px">${copy.icon} ${escapeHtml(copy.title)}</h1>
      <p style="font-size:14px;line-height:1.6;color:#c8d6e5;margin:12px 0">Hi ${escapeHtml(name)},</p>
      <p style="font-size:14px;line-height:1.6;color:#c8d6e5;margin:0 0 20px">${escapeHtml(message)}</p>
      <a href="${escapeHtml(url)}" style="display:inline-block;background:#38bdf8;color:#04121f;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:10px">Open in Studn't</a>
      <p style="font-size:11px;color:#8a99ad;margin:22px 0 0;line-height:1.5">
        You receive this because someone interacted with your doubts or answers on Studn't.
      </p>
    </div>
  </div>`;

  return { subject: `${copy.icon} ${copy.title} — Studn't`, text, html };
}

/**
 * The signup confirmation mail.
 *
 * The URL carries the signed, expiring token; this template only words it. It is
 * deliberately separate from the notification template because it is the one
 * message that is about the account rather than about a doubt.
 */
function buildVerificationEmail({ recipientName, email, url, hours = 24 }) {
  const name = String(recipientName || 'there').split(' ')[0];
  const address = String(email || 'your email address');

  const text = [
    `Hi ${name},`,
    '',
    `Confirm this address (${address}) to finish setting up your Studn't account:`,
    '',
    url,
    '',
    `The link expires in ${hours} hour${hours === 1 ? '' : 's'}.`,
    'Until you confirm, notifications stay in the bell and no email is sent to you.',
    '',
    "If you did not create a Studn't account, ignore this message.",
    '',
    "— Studn't"
  ].join('\n');

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;background:#07101f;padding:28px;color:#c8d6e5">
    <div style="max-width:520px;margin:0 auto;background:#0b1424;border:1px solid rgba(56,189,248,.18);border-radius:14px;padding:24px">
      <div style="font-size:12px;letter-spacing:.14em;color:#38bdf8;text-transform:uppercase">Studn't</div>
      <h1 style="font-size:18px;color:#eaf2fb;margin:10px 0 4px">✉️ Confirm your email</h1>
      <p style="font-size:14px;line-height:1.6;color:#c8d6e5;margin:12px 0">Hi ${escapeHtml(name)},</p>
      <p style="font-size:14px;line-height:1.6;color:#c8d6e5;margin:0 0 20px">
        Confirm <strong style="color:#eaf2fb">${escapeHtml(address)}</strong> to finish setting up your account.
      </p>
      <a href="${escapeHtml(url)}" style="display:inline-block;background:#38bdf8;color:#04121f;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:10px">Confirm my email</a>
      <p style="font-size:12px;color:#8a99ad;margin:18px 0 0;line-height:1.5">
        The link expires in ${hours} hour${hours === 1 ? '' : 's'}. Until you confirm, notifications stay in the bell and no email is sent to you.
      </p>
      <p style="font-size:11px;color:#8a99ad;margin:12px 0 0;line-height:1.5">
        If you did not create a Studn't account, ignore this message.
      </p>
    </div>
  </div>`;

  return { subject: "✉️ Confirm your email — Studn't", text, html };
}

module.exports = { buildNotificationEmail, buildVerificationEmail, absoluteLink, frontendUrl };
