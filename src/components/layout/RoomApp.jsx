import { useCallback, useEffect, useRef, useState } from 'react';
import { api, currentUser, getToken } from '../../services/bridge.js';

/*
 * The shared room for one live co-code session.
 *
 * Chat and shared editor updates use one append-only event log that the room
 * short-polls, so the feature needs no separate realtime server.
 */

const POLL_MS = 1200;

export default function RoomApp() {
  const sessionId = new URLSearchParams(window.location.search).get('session') || '';

  const [session, setSession] = useState(null);
  const [meId, setMeId] = useState(() => currentUser()?.id || null);
  const [error, setError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [codeText, setCodeText] = useState('');
  const [interactionError, setInteractionError] = useState('');

  const lastSeq = useRef(0);
  const seen = useRef(new Set());
  const codeTimer = useRef(null);
  const chatEnd = useRef(null);

  const isInitiator = Boolean(session && meId && session.requester?.id === meId);
  const peer = session ? (isInitiator ? session.asker : session.requester) : null;

  // ── Boot ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!getToken()) {
      window.location.replace('login.html');
      return;
    }

    if (!sessionId) {
      setError('No session was given.');
      setLoading(false);
      return;
    }

    api.me()
      .then((data) => setMeId(data.user?.id || data.user?._id || null))
      .catch(() => {});

    api.getSession(sessionId)
      .then((data) => setSession(data.session))
      .catch((loadError) => setError(loadError.message || 'This room could not be opened.'))
      .finally(() => setLoading(false));
  }, [sessionId]);

  // ── Event application ─────────────────────────────────────────────────
  const applyEvent = useCallback(
    (event) => {
      if (seen.current.has(event.id)) return;
      seen.current.add(event.id);
      lastSeq.current = Math.max(lastSeq.current, event.seq);

      const mine = meId && String(event.actor?.id || event.actor) === String(meId);

      switch (event.type) {
        case 'chat':
          setMessages((current) => [...current, event]);
          break;
        case 'code':
          if (!mine) {
            setCodeText(event.payload?.text || '');
          }
          break;
        default:
          break;
      }
    },
    [meId]
  );

  // ── Poll ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!session || session.status !== 'accepted') return undefined;

    let alive = true;
    let timer = null;

    async function tick() {
      try {
        const data = await api.getSessionEvents(sessionId, lastSeq.current);
        if (!alive) return;

        (data.events || []).forEach(applyEvent);

        if (data.session) {
          setSession((current) =>
            current
              ? { ...current, status: data.session.status }
              : current
          );
        }
      } catch (_error) {
        // A dropped poll is normal; the next one picks up where this left off.
      } finally {
        if (alive) timer = setTimeout(tick, POLL_MS);
      }
    }

    tick();

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [session?.status, sessionId, applyEvent]);

  useEffect(() => {
    if (!session || session.status !== 'requested') return undefined;

    let alive = true;
    let timer = null;

    async function refreshRequest() {
      try {
        const data = await api.getSession(sessionId);
        if (alive) setSession(data.session);
      } catch (_error) {
        // A temporary network failure should not hide the pending decision controls.
      } finally {
        if (alive) timer = setTimeout(refreshRequest, 5000);
      }
    }

    timer = setTimeout(refreshRequest, 5000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [session?.status, sessionId]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  // ── Sending ───────────────────────────────────────────────────────────
  async function post(type, payload) {
    const { event } = await api.postSessionEvent(sessionId, type, payload);
    applyEvent(event);
    return event;
  }

  async function sendChat(event) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setInteractionError('');
    try {
      await post('chat', { text: text.slice(0, 2000) });
    } catch (sendError) {
      setInteractionError(sendError.message || 'Could not send this message.');
    }
  }

  function changeCode(next) {
    setCodeText(next);
    setInteractionError('');
    clearTimeout(codeTimer.current);
    codeTimer.current = setTimeout(() => {
      post('code', { text: next.slice(0, 20000) }).catch((saveError) => {
        setInteractionError(saveError.message || 'Could not sync the shared code.');
      });
    }, 500);
  }

  useEffect(() => () => clearTimeout(codeTimer.current), []);

  // ── Session actions ───────────────────────────────────────────────────
  async function endSession() {
    try {
      await api.updateSession(sessionId, 'end');
      setSession((current) => (current ? { ...current, status: 'ended' } : current));
    } catch (endError) {
      setInteractionError(endError.message || 'Could not end this session.');
    }
  }

  async function decideSession(action) {
    setDecisionBusy(true);
    setDecisionError('');
    try {
      const data = await api.updateSession(sessionId, action);
      setSession(data.session);
    } catch (decisionFailure) {
      setDecisionError(decisionFailure.message || 'Could not update this live-session request.');
    } finally {
      setDecisionBusy(false);
    }
  }

  if (loading) return <div className="sx-room sx-room--center">Opening room…</div>;

  if (error) {
    return (
      <div className="sx-room sx-room--center">
        <h1 className="sx-room__title">Room unavailable</h1>
        <p className="sx-muted">{error}</p>
        <a className="sx-btn sx-btn--primary" href="dashboard.html">
          Back to dashboard
        </a>
      </div>
    );
  }

  if (!session) return null;

  if (session.status === 'requested') {
    const askerId = session.asker?.id || session.asker?._id;
    const canDecide = meId && String(askerId) === String(meId);

    return (
      <div className="sx-room sx-room--center">
        <h1 className="sx-room__title">{canDecide ? 'Live session request' : 'Waiting for an answer'}</h1>
        <p className="sx-muted">
          {canDecide
            ? `${session.requester?.name || 'A helper'} wants to start a live session for “${session.doubt?.title || 'your doubt'}”.`
            : `${session.asker?.name || 'The student'} has not accepted this live session yet. The room opens as soon as they do.`}
        </p>
        {canDecide && (
          <>
            <div className="sx-dock__item-actions">
              <button
                type="button"
                className="sx-btn sx-btn--primary"
                disabled={decisionBusy}
                onClick={() => decideSession('accept')}
              >
                {decisionBusy ? 'Updating…' : 'Accept live session'}
              </button>
              <button
                type="button"
                className="sx-btn sx-btn--ghost"
                disabled={decisionBusy}
                onClick={() => decideSession('decline')}
              >
                Reject request
              </button>
            </div>
            {decisionError && <p className="sx-error">{decisionError}</p>}
          </>
        )}
        <a className="sx-btn sx-btn--ghost" href="dashboard.html">
          Back to dashboard
        </a>
      </div>
    );
  }

  if (session.status !== 'accepted') {
    return (
      <div className="sx-room sx-room--center">
        <h1 className="sx-room__title">Session {session.status}</h1>
        <p className="sx-muted">This co-code session is closed.</p>
        <a className="sx-btn sx-btn--primary" href="dashboard.html">
          Back to dashboard
        </a>
      </div>
    );
  }

  return (
    <div className="sx-room">
      <header className="sx-room__head">
        <div>
          <div className="sx-room__eyebrow">LIVE CO-CODE SESSION</div>
          <h1 className="sx-room__title">{session.doubt?.title || 'Study room'}</h1>
          <p className="sx-muted sx-tiny">
            with {peer?.name || 'your partner'} · room {session.roomId.slice(0, 8)}
          </p>
        </div>
        <div className="sx-room__actions">
          <span className="sx-badge">CHAT + SHARED CODE</span>
          <button type="button" className="sx-btn sx-btn--ghost" onClick={endSession}>
            End session
          </button>
          <a className="sx-btn sx-btn--ghost" href="dashboard.html">
            Leave
          </a>
        </div>
      </header>

      {interactionError && <p className="sx-error" role="alert">{interactionError}</p>}

      <div className="sx-room__grid">
        <section className="sx-room__chat">
          <div className="sx-room__section-head">
            <span className="sx-label">CHAT</span>
            <span className="sx-muted sx-tiny">{messages.length} messages</span>
          </div>

          <div className="sx-chat">
            {messages.length === 0 && <p className="sx-muted">No messages yet. Say hello 👋</p>}
            {messages.map((message) => {
              const mine = meId && String(message.actor?.id) === String(meId);
              return (
                <div key={message.id} className={`sx-msg ${mine ? 'sx-msg--mine' : ''}`}>
                  <span className="sx-msg__author">{mine ? 'You' : message.actor?.name || 'Partner'}</span>
                  <p className="sx-msg__text">{message.payload?.text}</p>
                </div>
              );
            })}
            <div ref={chatEnd} />
          </div>

          <form className="sx-chat__form" onSubmit={sendChat}>
            <input
              className="sx-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Message your partner…"
              maxLength={2000}
            />
            <button type="submit" className="sx-btn sx-btn--primary">
              Send
            </button>
          </form>
        </section>

        <section className="sx-room__editor">
          <div className="sx-room__section-head">
            <span className="sx-label">SHARED CODE</span>
          </div>
          <textarea
            className="sx-textarea sx-textarea--code sx-editor"
            value={codeText}
            spellCheck={false}
            onChange={(event) => changeCode(event.target.value)}
            placeholder="Paste the code you are both debugging…"
          />
        </section>
      </div>
    </div>
  );
}
