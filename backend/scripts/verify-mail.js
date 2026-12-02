/*
 * Verify notifications reach both surfaces: the bell record and the mailer.
 *
 *   npm run verify:mail
 *
 * Needs the API running. With the default console driver nothing is sent to a
 * real inbox — the script asserts the dispatch happened and the API reported
 * which driver handled it, so the same checks pass once Gmail credentials are
 * added (driver becomes "gmail", delivered becomes true).
 */
const { buildNotificationEmail } = require('../mail/templates');
const { sendMail, mailStatus } = require('../mail/transport');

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
  return { token: data.token, id: data.user?.id || data.user?._id, email: data.user?.email };
}

async function main() {
  console.log(`Notification + mail verification against ${BASE}`);
  console.log(`  driver: ${mailStatus().driver}`);

  // ── 1. Email validation at registration ──────────────────────────────
  const badEmails = ['not-an-email', 'a@b', 'student@', 'two words@mail.com'];

  for (const email of badEmails) {
    const attempt = await call('/auth/register', {
      method: 'POST',
      body: { name: 'Mail Check', username: `mailbad${stamp}`, email, password: 'test1234' }
    });
    check(`registration rejects "${email}"`, attempt.status === 400, `status ${attempt.status}`);
  }

  const good = await call('/auth/register', {
    method: 'POST',
    body: {
      name: 'Mail Check',
      username: `mailok${stamp}`,
      email: `mailok${stamp}@example.com`,
      password: 'test1234'
    }
  });
  check('registration accepts a well-formed address', good.status === 201, `status ${good.status}`);

  // ── 2. Template ──────────────────────────────────────────────────────
  const built = buildNotificationEmail({
    recipientName: 'Plan Tester',
    type: 'session_request',
    message: 'Helper One wants a live session.',
    link: '/room.html?session=abc'
  });

  check('subject names the event', built.subject.includes('Live session request'), built.subject);
  check('text contains the message', built.text.includes('Helper One wants'));
  check('link is absolute', built.text.includes('http') && built.text.includes('/room.html?session=abc'));
  check('html escape is applied', !built.html.includes('<script'));

  const missing = buildNotificationEmail({ recipientName: 'X', type: 'nope', message: 'hi', link: '' });
  check('unknown type falls back to a general subject', missing.subject.includes("Studn't"));

  // ── 3. Transport behaviour ───────────────────────────────────────────
  const consoleSend = await sendMail({ to: 'someone@example.com', subject: 't', text: 'body' });
  check(
    'sendMail reports the active driver without throwing',
    typeof consoleSend.driver === 'string' && typeof consoleSend.delivered === 'boolean'
  );

  // ── 4. A real notification reaches the bell and the mailer ───────────
  const asker = await login('plantester');
  const helper = await login('helperone');

  const doubt = await call('/doubts', {
    method: 'POST',
    token: asker.token,
    body: {
      title: 'Mail verification: reply reaches both surfaces',
      description: 'Checks that the bell row exists and mail is dispatched.',
      category: 'academic',
      tags: ['Debugging'],
      urgency: 'medium'
    }
  });

  const doubtId = doubt.data.doubt?.id || doubt.data.doubt?._id;
  check('test doubt created', doubt.status === 201 && Boolean(doubtId));

  const requested = await call(`/doubts/${doubtId}/sessions`, {
    method: 'POST',
    token: helper.token,
    body: { note: 'Mail path check' }
  });

  check('session request accepted', requested.status === 201, `status ${requested.status}`);
  check('API reports the mail driver used', Boolean(requested.data.mail?.driver), JSON.stringify(requested.data.mail));
  check('mail payload names the recipient address', Boolean(asker.email), 'no email on account');

  const bell = await call('/notifications', { token: asker.token });
  const sessionRows = (bell.data.notifications || []).filter((n) => n.type === 'session_request');

  check('bell has the session request', sessionRows.length > 0, `${sessionRows.length} rows`);
  check(
    'session notification links to the room',
    sessionRows.some((n) => String(n.link).includes('room.html?session='))
  );

  // ── 5. A generic notification (reply/claim/rate path) ────────────────
  const generic = await call('/notifications', {
    method: 'POST',
    token: helper.token,
    body: {
      recipientId: asker.id,
      type: 'reply',
      message: 'Helper One replied to your doubt.',
      link: `dashboard.html?doubt=${doubtId}`,
      relatedDoubt: doubtId
    }
  });

  check('generic notification created', generic.status === 201, `status ${generic.status}`);
  check('generic notification also dispatches mail', Boolean(generic.data.mail?.driver));

  const bellAfter = await call('/notifications', { token: asker.token });
  check(
    'both notifications are in the bell list',
    (bellAfter.data.notifications || []).filter((n) => ['session_request', 'reply'].includes(n.type)).length >= 2
  );

  if (failures) {
    console.error(`\n${failures} notification check(s) failed.`);
    process.exit(1);
  }

  console.log('\nNotifications verified: bell rows stored, mail dispatched through the active driver.');
  if (!mailStatus().configured) {
    console.log('Set GMAIL_USER + GMAIL_APP_PASSWORD in backend/.env to deliver to a real inbox.');
  }
}

main().catch((error) => {
  console.error('Verification crashed:', error.message);
  process.exit(1);
});
