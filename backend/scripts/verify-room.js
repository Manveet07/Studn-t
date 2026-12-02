/*
 * Verify the live co-code room end to end.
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

  const asker = await login('plantester');
  const helper = await login('helperone');
  const outsider = await login('outsider1');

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

  // 2. Session request + guard rails.
  const requested = await call(`/doubts/${doubtId}/sessions`, {
    method: 'POST',
    token: helper.token,
    body: { note: 'Share your screen, we will debug it together.' }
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

  // 3. Accept on chat first, then use the shared tools.
  const accepted = await call(`/sessions/${sessionId}`, {
    method: 'PATCH',
    token: asker.token,
    body: { action: 'accept', mode: 'chat' }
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

  const stroke = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: asker.token,
    body: { type: 'stroke', payload: { points: [[0.1, 0.2], [0.3, 0.4]], color: '#38bdf8', width: 3 } }
  });
  check('whiteboard stroke stored', stroke.status === 201 && stroke.data.event?.seq === 3);

  const signal = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'signal', payload: { to: asker.id, kind: 'offer', sdp: { type: 'offer', sdp: 'v=0' } } }
  });
  check('webrtc signal stored', signal.status === 201 && signal.data.event?.seq === 4);

  const tooBig = await call(`/sessions/${sessionId}/events`, {
    method: 'POST',
    token: helper.token,
    body: { type: 'chat', payload: { text: 'x'.repeat(30000) } }
  });
  check('oversized event refused', tooBig.status === 413, `status ${tooBig.status}`);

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
  check('all events are returned in order', seqs.join(',') === '1,2,3,4', seqs.join(','));
  check('session snapshot is included', helperView.data.session?.status === 'accepted');
  check('since=2 skips older events', (askerView.data.events || []).every((event) => event.seq > 2));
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

  console.log('\nRoom transport verified: membership, sequencing, chat, code, whiteboard, signalling.');
}

main().catch((error) => {
  console.error('Room verification crashed:', error.message);
  process.exit(1);
});
