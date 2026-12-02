const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendMail, mailStatus } = require('../mail/transport');
const { buildNotificationEmail } = require('../mail/templates');

/*
 * notifyUser — the single path a notification takes.
 *
 * It always writes the bell record first, then tries email. The order matters:
 * if Gmail is down or unconfigured, the in-app notification still exists and the
 * caller still gets a 2xx. The returned `mail` object says what happened, which
 * is what the verification script asserts on.
 *
 * Email is also gated on `emailVerified`: until the address is confirmed we have
 * no proof it belongs to this person, so the notification waits in the bell and
 * nothing is sent. Confirming does not retroactively mail the backlog — the bell
 * is where those live.
 */

const UNVERIFIED_REASON = 'email not verified — notification kept in the bell';

async function notifyUser({
  recipient,
  type,
  message,
  link = '',
  actor = null,
  relatedDoubt = null,
  email = true
}) {
  const notification = await Notification.create({
    recipient,
    type: String(type || 'general').slice(0, 60),
    message: String(message || '').trim().slice(0, 500),
    link: String(link || '').slice(0, 300),
    actor: actor || null,
    relatedDoubt: relatedDoubt || null
  });

  if (!email) return { notification, mail: { driver: 'off', delivered: false, reason: 'email disabled' } };

  const user = await User.findById(recipient).select('name email emailVerified').lean();

  if (!user || !user.email) {
    return { notification, mail: { driver: 'off', delivered: false, reason: 'recipient has no email' } };
  }

  if (!user.emailVerified) {
    return {
      notification,
      mail: { driver: mailStatus().driver, delivered: false, reason: UNVERIFIED_REASON }
    };
  }

  const built = buildNotificationEmail({
    recipientName: user.name,
    type: notification.type,
    message: notification.message,
    link: notification.link
  });

  const mail = await sendMail({
    to: user.email,
    subject: built.subject,
    text: built.text,
    html: built.html
  });

  return { notification, mail };
}

module.exports = { notifyUser, UNVERIFIED_REASON };
