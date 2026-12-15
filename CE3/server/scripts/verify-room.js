/*
 * Verify the live chat and shared-code room end to end.
 *
 *   npm run verify:room
 *
 * Needs the API running. Everything goes through HTTP exactly as the React room
 * does, so a passing run proves the event log, membership checks and sequence
 * numbers work for two different signed-in students.
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:5000/api';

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

  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function login(identifier) {
  const { status, data } = await call('/auth/login', {
    method: 'POST',
    body: { identifier, password: 'test1234' }
  });

  if (status !== 200 || !data.token) {
    throw new Error(`Could not sign in as ${identifier}: ${data.message || status}`);
  }

  return { token: data.token, id: data.user?.id || data.user?._id };
}

async function main() {
  console.log(`Room verification against ${BASE}`);

  const malformed = await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"password":' });
  check('malformed JSON returns 400', malformed.status === 400);
  const oversized = await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'x'.repeat(1024 * 1024 + 1) }) });
  check('oversized JSON returns 413', oversized.status === 413);
  const invalidLogin = await call('/auth/login', { method: 'POST', body: { identifier: 'plantester', password: { invalid: true } } });
  check('non-string login password refused', invalidLogin.status === 400);
  const invalidRegistration = await call('/auth/register', { method: 'POST', body: { name: 'Test User', username: 'invalidtest', email: 'invalid@example.com', password: 12345678 } });
  check('non-string registration password refused', invalidRegistration.status === 400);
  const longPassword = await call('/auth/register', { method: 'POST', body: { name: 'Test User', username: 'invalidtest', email: 'invalid@example.com', password: 'é'.repeat(37) } });
  check('bcrypt byte limit enforced during registration', longPassword.status === 400);

  const asker = await login('plantester');
  const helper = await login('helperone');
  const outsider = await login('outsider1');

  const forged = await call('/notifications', { method: 'POST', token: outsider.token, body: { recipientId: asker.id, type: 'general', message: 'forged' } });
  check('arbitrary client notification refused', forged.status === 403);

  // 1. A co-code doubt to attach the session to.
  const created = await call('/doubts', {
    method: 'POST',
    token: asker.token,
    body: {
      title: 'Room verification: why does my reducer drop state?',
      description: 'Reducer returns undefined when the action is unknown.',
      category: 'academic',
      tags: ['JavaScript'],
      urgency: 'high',
      coCode: true
    }
  });

  check('doubt created', created.status === 201, `status ${created.status}`);
  check('doubt keeps the co-code flag', created.data.doubt?.coCode === true);

  const doubtId = created.data.doubt?.id || created.data.doubt?._id;
  if (!doubtId) throw new Error('No doubt id returned.');

  const raceDoubt = await call('/doubts', { method: 'POST', token: asker.token, body: { title: 'Concurrent claim regression', description: 'Only one helper can claim this.' } });
  const raceId = raceDoubt.data.doubt?.id;
  if (!raceId) throw new Error('Missing race fixture.');
  const claims = await Promise.all([helper, outsider].map(user => call('/doubts/' + raceId + '/claim', { method: 'POST', token: user.token, body: {} })));
  check('only one simultaneous claim succeeds', claims.map(r => r.status).sort().join(',') === '200,409');
  const alerts = await call('/notifications', { token: asker.token });
  check('server produces exactly one claim notification', (alerts.data.notifications || []).filter(n => n.type === 'claim' && String(n.relatedDoubt) === raceId).length === 1);
  const resolutions = await Promise.all([1, 2].map(() => call('/doubts/' + raceId + '/resolve', { method: 'POST', token: asker.token, body: {} })));
  check('only one simultaneous resolution succeeds', resolutions.map(r => r.status).sort().join(',') === '200,409');

  // 2. Session request + guard rails.
  const requested = await call(`/doubts/${doubtId}/sessions`, {
    method: 'POST',
    token: helper.token,
    body: { note: 'Share your code, we will debug it together.' }
  });
  check('session requested', requested.status === 201, `status ${requested.status}`);

  const sessionId = requested.data.session?.id || requested.data.session?._id;
  if (!sessionId) throw new Error('No session id returned.');
  check('room id generated', Boolean(requested.data.session?.roomId));
  check('join path points at the room page', String(requested.data.joinPath || '').includes('room.html?session='));

  const beforeAccept = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'too early' } }
  });
  check('posting before accept is refused', beforeAccept.status === 409, `status ${beforeAccept.status}`);

  const outsiderRead = await call(`/sessions/${sessionId}/events`, { token: outsider.token });
  check('outsider cannot read the room', outsiderRead.status === 403, `status ${outsiderRead.status}`);

  // 3. Accept the request, then use chat and shared code.
  const accepted = await call(`/sessions/${sessionId}`, {
    method: 'PATCH',
    token: asker.token,
    body: { action: 'accept' }
  });
  check('session accepted', accepted.status === 200 && accepted.data.session?.status === 'accepted');

  const chat = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'Paste the switch statement.' } }
  });
  check('chat event stored', chat.status === 201 && chat.data.event?.seq === 1, `seq ${chat.data.event?.seq}`);

  const code = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: asker.token,
    body: { type: 'code', payload: { text: 'switch (action.type) { default: return state; }' } }
  });
  check('shared code event stored', code.status === 201 && code.data.event?.seq === 2);

  const followupChat = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'Now update the second line.' } }
  });
  check('follow-up chat event stored', followupChat.status === 201 && followupChat.data.event?.seq === 3);

  const whiteboardEvent = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: asker.token,
    body: { type: 'stroke', payload: { points: [[0.1, 0.2], [0.3, 0.4]], color: '#38bdf8', width: 3 } }
  });
  check('whiteboard events are disabled', whiteboardEvent.status === 400);

  const signalEvent = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'signal', payload: { to: asker.id, kind: 'offer', sdp: { type: 'offer', sdp: 'v=0' } } }
  });
  check('media signalling events are disabled', signalEvent.status === 400);

  const tooBig = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'x'.repeat(30000) } }
  });
  check('oversized event refused', tooBig.status === 413, `status ${tooBig.status}`);

  const arrayPayload = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: [] }
  });
  check('array payload refused', arrayPayload.status === 400);

  const badType = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'nope', payload: {} }
  });
  check('unknown event type refused', badType.status === 400, `status ${badType.status}`);

  // 4. Both sides read the same ordered log.
  const helperView = await call(`/sessions/${sessionId}/events?since=0`, { token: helper.token });
  const askerView = await call(`/sessions/${sessionId}/events?since=2`, { token: asker.token });

  const seqs = (helperView.data.events || []).map((event) => event.seq);
  check('all events are returned in order', seqs.join(',') === '1,2,3', seqs.join(','));
  check('session snapshot is included', helperView.data.session?.status === 'accepted');
  const newerEvents = askerView.data.events || [];
  check('since=2 returns only newer events', newerEvents.length === 1 && newerEvents[0].seq === 3);
  check('actor is populated for chat', Boolean(helperView.data.events?.[0]?.actor?.name));

  // 5. Ending closes the room to new events.
  const ended = await call(`/sessions/${sessionId}`, {
    method: 'PATCH',
    token: asker.token,
    body: { action: 'end' }
  });
  check('session ended', ended.status === 200 && ended.data.session?.status === 'ended');

  const afterEnd = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'still there?' } }
  });
  check('posting after end is refused', afterEnd.status === 409, `status ${afterEnd.status}`);

  if (failures) {
    console.error(`\n${failures} room check(s) failed.`);
    process.exit(1);
  }

  console.log('\nRoom transport verified: membership, sequencing, chat and shared code.');
}

main().catch((error) => {
  console.error('Room verification crashed:', error.message);
  process.exit(1);
});
