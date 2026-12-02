/*
 * Verify email ownership at signup: the flag, the signed expiring link, and the
 * rule that unconfirmed addresses only ever get the in-app bell row.
 *
 *   npm run verify:email
 *
 * Needs the API running (it signs tokens with the same JWT_SECRET from .env).
 * Works with any mail driver: the console driver prints the mail instead of
 * delivering it, and the checks assert the dispatch decision, not Gmail.
 */
require('dotenv').config();

const jwt = require('jsonwebtoken');
const { createVerificationToken, ttlHours } = require('../services/emailVerification');
const { buildVerificationEmail } = require('../mail/templates');
const { mailStatus } = require('../mail/transport');

const BASE = process.env.API_BASE || 'http://127.0.0.1:5000/api';
const stamp = Date.now();

let failures = 0;

function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function call(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  return { status: response.status, data: await response.json().catch(() => ({})) };
}

async function login(identifier) {
  const { status, data } = await call('/auth/login', {
    method: 'POST',
    body: { identifier, password: 'test1234' }
  });
  if (status !== 200 || !data.token) throw new Error(`Could not sign in as ${identifier}`);
  return { token: data.token, id: data.user?.id || data.user?._id };
}

async function notifyOther(senderToken, recipientId, message) {
  return call('/notifications', {
    method: 'POST',
    token: senderToken,
    body: { recipientId, type: 'reply', message, link: 'dashboard.html' }
  });
}

async function main() {
  console.log(`Email verification checks against ${BASE}`);
  console.log(`  mail driver: ${mailStatus().driver}   link lifetime: ${ttlHours()}h`);

  const email = `verify${stamp}@example.com`;
  const username = `verify${stamp}`;

  // ── 1. Signup starts unverified and sends the link ───────────────────
  const signup = await call('/auth/register', {
    method: 'POST',
    body: { name: 'Verify Check', username, email, password: 'test1234' }
  });

  check('registration succeeds', signup.status === 201, `status ${signup.status}`);
  const token = signup.data.token;
  const userId = signup.data.user?.id || signup.data.user?._id;
  check('new account is not verified yet', signup.data.user?.emailVerified !== true);
  check('signup reports the verification mail step', Boolean(signup.data.emailVerification?.required));
  check('signup reports which driver handled the mail', Boolean(signup.data.emailVerification?.driver),
    JSON.stringify(signup.data.emailVerification));

  // ── 2. The template carries a signed, absolute link ──────────────────
  const built = buildVerificationEmail({
    recipientName: 'Verify Check',
    email,
    url: 'http://localhost:5000/api/auth/verify-email?token=abc.def',
    hours: ttlHours()
  });
  check('verification subject asks for confirmation', /confirm/i.test(built.subject), built.subject);
  check('verification text names the address', built.text.includes(email));
  check('verification text carries the link', built.text.includes('/api/auth/verify-email?token='));
  check('verification text states the expiry', built.text.includes(`${ttlHours()} hour`));
  check('verification html contains the link', built.html.includes('verify-email?token='));
  check('verification html escapes the address', built.html.includes(email));

  // ── 3. Unverified address: bell row yes, email no ────────────────────
  const helper = await login('helperone');

  const blocked = await notifyOther(helper.token, userId, `Unverified check ${stamp}`);
  check('notification is created for an unverified account', blocked.status === 201, `status ${blocked.status}`);
  check('no email is dispatched before confirmation', blocked.data.mail?.delivered === false,
    JSON.stringify(blocked.data.mail));
  check('API explains the notification stayed in the bell', /not verified/i.test(String(blocked.data.mail?.reason)),
    JSON.stringify(blocked.data.mail));

  const bell = await call('/notifications', { token });
  check('the notification is in the bell list',
    (bell.data.notifications || []).some((n) => String(n.message).includes(`Unverified check ${stamp}`)));

  // ── 4. Resend while unverified ───────────────────────────────────────
  const unauthenticatedResend = await call('/auth/verify-email/resend', { method: 'POST', body: {} });
  check('resend requires a signed-in user', unauthenticatedResend.status === 401,
    `status ${unauthenticatedResend.status}`);

  const resent = await call('/auth/verify-email/resend', { method: 'POST', token, body: {} });
  check('resend issues a fresh link', resent.status === 200 && resent.data.alreadyVerified === false,
    JSON.stringify(resent.data));
  check('resend reports the mail driver', Boolean(resent.data.mail?.driver));

  // ── 5. The signed link verifies the address ──────────────────────────
  const validToken = createVerificationToken({ _id: userId, email });
  const verified = await call(`/auth/verify-email?format=json&token=${encodeURIComponent(validToken)}`);
  check('a valid link verifies the address', verified.status === 200 && verified.data.verified === true,
    JSON.stringify(verified.data));
  check('verification reports it was the first confirmation', verified.data.alreadyVerified === false);

  const me = await call('/auth/me', { token });
  check('the account now reports emailVerified', me.data.user?.emailVerified === true,
    JSON.stringify(me.data.user?.emailVerified));

  const replay = await call(`/auth/verify-email?format=json&token=${encodeURIComponent(validToken)}`);
  check('clicking the same link twice is safe', replay.status === 200 && replay.data.alreadyVerified === true);

  const resendAfter = await call('/auth/verify-email/resend', { method: 'POST', token, body: {} });
  check('resend says the address is already confirmed', resendAfter.data.alreadyVerified === true);

  // ── 6. Bad links are refused ─────────────────────────────────────────
  const expiredToken = createVerificationToken({ _id: userId, email }, { expiresInSeconds: -60 });
  const expired = await call(`/auth/verify-email?format=json&token=${encodeURIComponent(expiredToken)}`);
  check('an expired link is refused', expired.status === 400 && expired.data.code === 'expired',
    JSON.stringify(expired.data));

  const tampered = `${validToken.slice(0, -3)}abc`;
  const badSignature = await call(`/auth/verify-email?format=json&token=${encodeURIComponent(tampered)}`);
  check('a tampered link is refused', badSignature.status === 400 && badSignature.data.code === 'invalid',
    JSON.stringify(badSignature.data));

  const staleToken = jwt.sign(
    { userId, email: 'someone-else@example.com', purpose: 'verify-email' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const stale = await call(`/auth/verify-email?format=json&token=${encodeURIComponent(staleToken)}`);
  check('a link for a different address is refused', stale.status === 400 && stale.data.code === 'stale',
    JSON.stringify(stale.data));

  const missing = await call('/auth/verify-email?format=json');
  check('a missing token is refused', missing.status === 400, `status ${missing.status}`);

  // ── 7. After confirmation the same notification path sends mail ──────
  const allowed = await notifyOther(helper.token, userId, `Verified check ${stamp}`);
  check('notification after confirmation still reaches the bell', allowed.status === 201);
  check('email is attempted once the address is confirmed',
    !/not verified/i.test(String(allowed.data.mail?.reason)),
    JSON.stringify(allowed.data.mail));
  check('the mail result names a driver', Boolean(allowed.data.mail?.driver));

  if (failures) {
    console.error(`\n${failures} email-verification check(s) failed.`);
    process.exit(1);
  }

  console.log('\nEmail verification verified: signed expiring link, flag persisted, bell-only until confirmed.');
  if (!mailStatus().configured) {
    console.log('Set GMAIL_USER + GMAIL_APP_PASSWORD in backend/.env to deliver the confirmation link for real.');
  }
}

main().catch((error) => {
  console.error('Verification crashed:', error.message);
  process.exit(1);
});
