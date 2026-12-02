const nodemailer = require('nodemailer');

/*
 * The one place mail leaves the server.
 *
 * Three drivers, chosen by MAIL_DRIVER or inferred from the credentials:
 *   gmail   — real delivery through smtp.gmail.com with an App Password
 *   console — the default when nothing is configured; prints the message so
 *             development is honest about what would have been sent
 *   off     — never send (useful for a load test or a locked-down deploy)
 *
 * sendMail never throws: a notification must still be stored and shown in the
 * bell even when the mail server is down.
 */

const DRIVERS = new Set(['gmail', 'console', 'off']);

let cachedTransport = null;
let cachedKey = '';

function settings() {
  const user = String(process.env.GMAIL_USER || '').trim();
  // Google shows app passwords in four groups of four; people paste the spaces.
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const requested = String(process.env.MAIL_DRIVER || '').trim().toLowerCase();

  const driver = DRIVERS.has(requested)
    ? requested
    : user && pass
      ? 'gmail'
      : 'console';

  return {
    driver,
    user,
    pass,
    from: String(process.env.MAIL_FROM || '').trim() || (user ? `Studn't <${user}>` : "Studn't <no-reply@studnt.local>")
  };
}

function transport(config) {
  const key = `${config.user}:${config.pass}`;
  if (cachedTransport && cachedKey === key) return cachedTransport;

  cachedTransport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: config.user, pass: config.pass }
  });
  cachedKey = key;

  return cachedTransport;
}

/** Which driver would be used right now, without sending anything. */
function mailStatus() {
  const config = settings();
  return {
    driver: config.driver,
    configured: config.driver === 'gmail' && Boolean(config.user && config.pass),
    from: config.from
  };
}

async function sendMail({ to, subject, text, html, replyTo }) {
  const config = settings();

  if (!to) return { driver: config.driver, delivered: false, reason: 'no recipient address' };

  if (config.driver === 'off') {
    return { driver: 'off', delivered: false, reason: 'MAIL_DRIVER=off' };
  }

  if (config.driver === 'console' || !config.user || !config.pass) {
    console.log(`\n[mail:console] to=${to} subject="${subject}"\n${text}\n`);
    return {
      driver: 'console',
      delivered: false,
      reason: 'console driver: set GMAIL_USER + GMAIL_APP_PASSWORD to send for real'
    };
  }

  try {
    const info = await transport(config).sendMail({
      from: config.from,
      to,
      subject,
      text,
      html,
      replyTo: replyTo || undefined
    });

    return { driver: 'gmail', delivered: true, messageId: info.messageId };
  } catch (error) {
    console.error(`[mail] ${to} failed: ${error.message}`);
    return { driver: 'gmail', delivered: false, reason: error.message };
  }
}

/** Startup health line; never blocks the server if Gmail is unreachable. */
async function verifyMailer() {
  const config = settings();

  if (config.driver !== 'gmail' || !config.user || !config.pass) {
    console.log(`Mail driver: ${config.driver} (not sending real email)`);
    return mailStatus();
  }

  try {
    await transport(config).verify();
    console.log(`Mail driver: gmail as ${config.user}`);
    return { ...mailStatus(), verified: true };
  } catch (error) {
    console.warn(`Mail driver: gmail, but login failed — ${error.message}`);
    return { ...mailStatus(), verified: false, reason: error.message };
  }
}

module.exports = { sendMail, mailStatus, verifyMailer };
