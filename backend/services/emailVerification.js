const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendMail } = require('../mail/transport');
const { buildVerificationEmail, frontendUrl } = require('../mail/templates');

/*
 * Email ownership verification.
 *
 * A confirmation link carries a signed JWT, so nothing secret has to be stored
 * in the database: the signature proves the link came from this server and the
 * `exp` claim makes it expire. The payload also pins the address the link was
 * sent to, so an address changed after the mail went out cannot be confirmed by
 * an old link.
 *
 * The flag itself lives on the user (`emailVerified`). `services/notify.js`
 * reads it: unconfirmed addresses still get the bell row, never the email.
 */

const PURPOSE = 'verify-email';
const DEFAULT_TTL_HOURS = 24;

class VerificationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VerificationError';
    this.code = code;
  }
}

function secret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is missing.');
  return process.env.JWT_SECRET;
}

/** Link lifetime in seconds (EMAIL_VERIFY_TTL_HOURS, default 24 hours). */
function ttlSeconds() {
  const hours = Number(process.env.EMAIL_VERIFY_TTL_HOURS || DEFAULT_TTL_HOURS);
  return Math.round((Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_TTL_HOURS) * 3600);
}

function ttlHours() {
  return Math.round(ttlSeconds() / 3600);
}

/** Where this API answers, used for the link in the email. */
function apiBaseUrl() {
  const explicit = String(process.env.PUBLIC_BASE_URL || '').trim();
  return (explicit || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
}

function createVerificationToken(user, { expiresInSeconds = ttlSeconds() } = {}) {
  const id = user._id || user.id;
  if (!id) throw new Error('Cannot sign a verification token without a user id.');
  return jwt.sign(
    {
      userId: String(id),
      email: String(user.email || '').trim().toLowerCase(),
      purpose: PURPOSE
    },
    secret(),
    { expiresIn: expiresInSeconds }
  );
}

/** The clickable link; it hits the API, which redirects to the login page. */
function verificationUrl(token) {
  return `${apiBaseUrl()}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
}

/**
 * Read and validate a link token.
 * Throws VerificationError with code `invalid` or `expired`.
 */
function readVerificationToken(token) {
  const value = String(token || '').trim();
  if (!value) throw new VerificationError('invalid', 'This confirmation link is not valid.');

  let payload;
  try {
    payload = jwt.verify(value, secret());
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new VerificationError('expired', 'This confirmation link has expired.');
    }
    throw new VerificationError('invalid', 'This confirmation link is not valid.');
  }

  if (!payload || payload.purpose !== PURPOSE || !payload.userId) {
    throw new VerificationError('invalid', 'This confirmation link is not valid.');
  }

  return payload;
}

/** Send (or resend) the confirmation mail. Never throws: returns the mail result. */
async function sendVerificationEmail(user) {
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return { driver: 'off', delivered: false, reason: 'account has no email address' };

  const token = createVerificationToken(user);
  const built = buildVerificationEmail({
    recipientName: user.name,
    email,
    url: verificationUrl(token),
    hours: ttlHours()
  });

  return sendMail({ to: email, subject: built.subject, text: built.text, html: built.html });
}

/** Consume a link token and mark the account verified (idempotent). */
async function verifyEmailToken(token) {
  const payload = readVerificationToken(token);
  const user = await User.findById(payload.userId);
  if (!user) throw new VerificationError('invalid', 'This confirmation link is not valid.');

  if (String(user.email || '').trim().toLowerCase() !== payload.email) {
    throw new VerificationError('stale', 'This link was issued for a different address. Request a new one.');
  }

  if (user.emailVerified) return { user, alreadyVerified: true };

  user.emailVerified = true;
  user.emailVerifiedAt = new Date();
  await user.save();

  return { user, alreadyVerified: false };
}

/** Where the browser lands after clicking the link. */
function verificationRedirectPath(code) {
  return `${frontendUrl()}/login.html?verified=${encodeURIComponent(code)}`;
}

module.exports = {
  VerificationError,
  createVerificationToken,
  readVerificationToken,
  verificationUrl,
  sendVerificationEmail,
  verifyEmailToken,
  verificationRedirectPath,
  ttlHours
};
