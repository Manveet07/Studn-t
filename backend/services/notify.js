const Notification = require('../models/Notification');

/*
 * notifyUser — the single path a notification takes.
 *
 * It writes the in-app bell record and returns it. There is no email surface:
 * everything a user needs to know lives in the bell.
 */

async function notifyUser({
  recipient,
  type,
  message,
  link = '',
  actor = null,
  relatedDoubt = null
}) {
  const notification = await Notification.create({
    recipient,
    type: String(type || 'general').slice(0, 60),
    message: String(message || '').trim().slice(0, 500),
    link: String(link || '').slice(0, 300),
    actor: actor || null,
    relatedDoubt: relatedDoubt || null
  });

  return { notification };
}

module.exports = { notifyUser };
