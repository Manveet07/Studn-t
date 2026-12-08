import { useCallback, useEffect, useRef, useState } from 'react';
import { api, currentUser, getToken } from '../lib/bridge.js';

/*
 * The live-session dock on the dashboard.
 *
 * A small floating panel, so nothing in the existing three-column layout moves.
 * It shows requests waiting on you, requests you sent, and sessions that are
 * already live. Accepting opens the room directly.
 */
const POLL_MS = 6000;
const DEDUPE_MS = 2000;

// One in-flight request per page: React can mount the dock twice (StrictMode or
// a re-render) and the dashboard previously fetched /api/sessions three times
// per load.
let inFlightSessions = null;
let lastSessionsAt = 0;

export default function SessionDock() {
  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [meId, setMeId] = useState(() => currentUser()?.id || null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const timer = useRef(null);

  const load = useCallback(async (force = false) => {
    if (!getToken()) return;
    if (!force && document.hidden) return;
    if (!force && Date.now() - lastSessionsAt < DEDUPE_MS) return;

    if (!inFlightSessions) {
      inFlightSessions = api.getSessions()
        .then((data) => {
          setSessions(data.sessions || []);
          setError('');
          lastSessionsAt = Date.now();
          return data;
        })
        .catch((loadError) => {
          setError(loadError.message || 'Could not load sessions.');
        })
        .finally(() => {
          inFlightSessions = null;
          setLoaded(true);
        });
    }

    await inFlightSessions;
  }, []);

  useEffect(() => {
    if (!getToken()) return undefined;

    api.me()
      .then((data) => setMeId(data.user?.id || data.user?._id || null))
      .catch(() => {});

    load(true);
    timer.current = setInterval(() => load(), POLL_MS);

    return () => clearInterval(timer.current);
  }, [load]);

  async function act(session, action, mode) {
    setBusy(session.id);
    setError('');
    try {
      const data = await api.updateSession(session.id, action, mode);
      setSessions((current) => current.map((item) => (item.id === session.id ? data.session : item)));

      if (action === 'accept') {
        window.location.href = `room.html?session=${encodeURIComponent(session.id)}`;
      }
    } catch (actionError) {
      setError(actionError.message || 'That action did not go through.');
    } finally {
      setBusy('');
    }
  }

  if (!getToken()) return null;

  const incoming = sessions.filter((s) => s.status === 'requested' && String(s.asker?.id) === String(meId));
  const outgoing = sessions.filter((s) => s.status === 'requested' && String(s.requester?.id) === String(meId));
  const live = sessions.filter((s) => s.status === 'accepted');
  const waiting = incoming.length + live.length;

  return (
    <div className="sx-dock">
      {open && (
        <div className="sx-dock__panel">
          <div className="sx-dock__head">
            <strong>Live sessions</strong>
            <button type="button" className="sx-link" onClick={() => load(true)}>
              Refresh
            </button>
          </div>

          {error && <p className="sx-error">{error}</p>}
          {loaded && sessions.length === 0 && <p className="sx-muted">No live sessions yet.</p>}

          {incoming.length > 0 && (
            <div className="sx-dock__group">
              <span className="sx-label">WAITING FOR YOU</span>
              {incoming.map((session) => (
                <div key={session.id} className="sx-dock__item">
                  <div className="sx-dock__item-main">
                    <strong>{session.requester?.name || 'A helper'}</strong>
                    <span className="sx-muted sx-tiny">
                      wants to help with “{session.doubt?.title || 'your doubt'}”
                    </span>
                    {session.note && <span className="sx-dock__note">{session.note}</span>}
                  </div>
                  <div className="sx-dock__item-actions">
                    <button
                      type="button"
                      className="sx-btn sx-btn--primary sx-btn--sm"
                      disabled={busy === session.id}
                      onClick={() => act(session, 'accept', 'chat')}
                    >
                      💬 Chat
                    </button>
                    <button
                      type="button"
                      className="sx-btn sx-btn--ghost sx-btn--sm"
                      disabled={busy === session.id}
                      onClick={() => act(session, 'accept', 'audio')}
                    >
                      🎙 Voice
                    </button>
                    <button
                      type="button"
                      className="sx-btn sx-btn--ghost sx-btn--sm"
                      disabled={busy === session.id}
                      onClick={() => act(session, 'accept', 'video')}
                    >
                      🎥 Video
                    </button>
                    <button
                      type="button"
                      className="sx-link sx-link--danger"
                      disabled={busy === session.id}
                      onClick={() => act(session, 'decline')}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {live.length > 0 && (
            <div className="sx-dock__group">
              <span className="sx-label">LIVE NOW</span>
              {live.map((session) => {
                const mine = String(session.requester?.id) === String(meId);
                const other = mine ? session.asker : session.requester;
                return (
                  <div key={session.id} className="sx-dock__item">
                    <div className="sx-dock__item-main">
                      <strong>{other?.name || 'Partner'}</strong>
                      <span className="sx-muted sx-tiny">{session.doubt?.title || 'Live session'}</span>
                    </div>
                    <div className="sx-dock__item-actions">
                      <a className="sx-btn sx-btn--primary sx-btn--sm" href={`room.html?session=${encodeURIComponent(session.id)}`}>
                        Open room
                      </a>
                      <button
                        type="button"
                        className="sx-link sx-link--danger"
                        disabled={busy === session.id}
                        onClick={() => act(session, 'end')}
                      >
                        End
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {outgoing.length > 0 && (
            <div className="sx-dock__group">
              <span className="sx-label">YOU ASKED</span>
              {outgoing.map((session) => (
                <div key={session.id} className="sx-dock__item">
                  <div className="sx-dock__item-main">
                    <strong>{session.asker?.name || 'Student'}</strong>
                    <span className="sx-muted sx-tiny">has not answered yet</span>
                  </div>
                  <button
                    type="button"
                    className="sx-link sx-link--danger"
                    disabled={busy === session.id}
                    onClick={() => act(session, 'cancel')}
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        className={`sx-dock__trigger ${waiting > 0 ? 'sx-dock__trigger--alert' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="sx-dock__dot" />
        Live
        {waiting > 0 && <span className="sx-dock__count">{waiting}</span>}
      </button>
    </div>
  );
}
