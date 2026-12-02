const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const {
  sendVerificationEmail,
  verifyEmailToken,
  verificationRedirectPath,
  VerificationError
} = require('../services/emailVerification');

// Pragmatic format check: something@something.tld, no spaces. It cannot prove
// the mailbox exists — the signed link mailed at signup does that — but it stops
// typos like "student@" or "student.gmail.com" from becoming accounts.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function makeToken(user) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is missing.');
  return jwt.sign({ userId: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

exports.register = async (req, res, next) => {
  try {
    const { name, username, email, password, university, campus, year, branch, bio, academicSkills, nonAcademicSkills } = req.body;
    if (!name || !username || !email || !password) {
      return res.status(400).json({ message: 'Name, username, email and password are required.' });
    }
    if (String(password).length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    const normalizedUsername = String(username).trim().toLowerCase();
    const normalizedEmail = String(email).trim().toLowerCase();

    if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 254) {
      return res.status(400).json({ message: 'Enter a valid email address, e.g. you@gmail.com.' });
    }

    const existing = await User.findOne({ $or: [{ username: normalizedUsername }, { email: normalizedEmail }] });
    if (existing) return res.status(409).json({ message: 'That username or email is already registered.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name, username: normalizedUsername, email: normalizedEmail, passwordHash,
      university, campus, year, branch, bio,
      academicSkills: Array.isArray(academicSkills) ? academicSkills : [],
      nonAcademicSkills: Array.isArray(nonAcademicSkills) ? nonAcademicSkills : [],
      emailVerified: false
    });

    // The account is usable immediately; mail is what proves ownership. A mail
    // failure must not fail the signup — the user can resend from the dashboard.
    let emailVerification = { required: true, driver: 'off', delivered: false, reason: 'not attempted' };
    try {
      const sent = await sendVerificationEmail(user);
      emailVerification = {
        required: true,
        driver: sent.driver,
        delivered: Boolean(sent.delivered),
        reason: sent.reason || ''
      };
    } catch (error) {
      emailVerification = { required: true, driver: 'off', delivered: false, reason: error.message };
      console.warn(`Could not send the verification mail to ${normalizedEmail}:`, error.message);
    }

    return res.status(201).json({
      message: 'Account created. Check your email to confirm the address.',
      token: makeToken(user),
      user,
      emailVerification
    });
  } catch (error) { next(error); }
};

exports.login = async (req, res, next) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) return res.status(400).json({ message: 'Username/email and password are required.' });
    const key = String(identifier).trim().toLowerCase();
    const user = await User.findOne({ $or: [{ username: key }, { email: key }] }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid username/email or password.' });
    }
    return res.json({ message: 'Login successful.', token: makeToken(user), user });
  } catch (error) { next(error); }
};

exports.me = (req, res) => res.json({ user: req.user });

function wantsJson(req) {
  return req.query.format === 'json'
    || String(req.get('accept') || '').toLowerCase().includes('application/json');
}

/**
 * GET /api/auth/verify-email?token=…
 *
 * From a mail client this is a browser navigation, so it answers with a redirect
 * to the login page carrying the outcome. `?format=json` (used by the
 * verification script) returns the same outcome as JSON instead.
 */
exports.verifyEmail = async (req, res, next) => {
  const token = req.query.token || (req.body && req.body.token);
  const json = wantsJson(req);

  try {
    const { user, alreadyVerified } = await verifyEmailToken(token);
    if (json) {
      return res.json({
        verified: true,
        alreadyVerified,
        emailVerified: true,
        user: { id: user._id.toString(), email: user.email, emailVerified: true }
      });
    }
    return res.redirect(302, verificationRedirectPath(alreadyVerified ? 'already' : '1'));
  } catch (error) {
    if (!(error instanceof VerificationError)) return next(error);
    if (json) return res.status(400).json({ verified: false, code: error.code, message: error.message });
    return res.redirect(302, verificationRedirectPath(error.code === 'expired' ? 'expired' : 'invalid'));
  }
};

/** POST /api/auth/verify-email/resend — signed-in user asks for a fresh link. */
exports.resendVerification = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'Account not found.' });
    if (user.emailVerified) {
      return res.json({ alreadyVerified: true, message: 'This email address is already confirmed.' });
    }

    const mail = await sendVerificationEmail(user);
    return res.json({
      alreadyVerified: false,
      message: mail.delivered
        ? 'Confirmation link sent. Check your inbox.'
        : 'Confirmation link queued; the mail driver could not deliver it.',
      mail
    });
  } catch (error) { next(error); }
};
