import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fileUrl, currentUser, getToken } from '../lib/bridge.js';

/*
 * The shared room for one live co-code session.
 *
 * Everything that has to cross the wire — chat, the shared editor, whiteboard
 * strokes and WebRTC offers/answers/candidates — goes through one append-only
 * event log that we short-poll. That keeps the room working on a single free
 * host with no socket or signalling server, and text chat is always there
 * whether or not the two students turn their cameras on.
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
  const [strokes, setStrokes] = useState([]);
  const [tool, setTool] = useState('pen');
  const [showBoard, setShowBoard] = useState(false);

  const [media, setMedia] = useState({ state: 'off', error: '', mic: true, cam: true });

  const lastSeq = useRef(0);
  const seen = useRef(new Set());
  const signalHandler = useRef(() => {});
  const codeTimer = useRef(null);
  const codeForeign = useRef(false);
  const chatEnd = useRef(null);

  const pcRef = useRef(null);
  const localStream = useRef(null);
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const pendingOffer = useRef(null);
  const pendingIce = useRef([]);

  const isInitiator = Boolean(session && meId && session.requester?.id === meId);
  const peer = session ? (isInitiator ? session.asker : session.requester) : null;
  const peerId = peer?.id || null;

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
            codeForeign.current = true;
            setCodeText(event.payload?.text || '');
          }
          break;
        case 'stroke':
          setStrokes((current) => [...current, { ...event.payload, author: event.actor?.name || '' }]);
          break;
        case 'clear':
          setStrokes([]);
          break;
        case 'signal':
          signalHandler.current(event.payload || {});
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
              ? { ...current, status: data.session.status, mode: data.session.mode }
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
    try {
      await post('chat', { text: text.slice(0, 2000) });
    } catch (sendError) {
      setMedia((current) => ({ ...current, error: sendError.message }));
    }
  }

  function changeCode(next) {
    setCodeText(next);
    clearTimeout(codeTimer.current);
    codeTimer.current = setTimeout(() => {
      post('code', { text: next.slice(0, 20000) }).catch(() => {});
    }, 500);
  }

  // ── Media ─────────────────────────────────────────────────────────────
  function closePeer({ preservePendingIce = false } = {}) {
    pcRef.current?.close();
    pcRef.current = null;
    if (!preservePendingIce) pendingIce.current = [];
  }

  function sendSignal(payload) {
    if (!peerId) {
      setMedia((current) => ({ ...current, error: 'Could not identify your partner for call setup.' }));
      return;
    }

    api.postSessionEvent(sessionId, 'signal', { ...payload, to: peerId }).catch((signalError) => {
      setMedia((current) => ({
        ...current,
        error: signalError.message || 'Could not send call setup data.'
      }));
    });
  }

  function buildPeer() {
    closePeer({ preservePendingIce: true });

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
    });

    if (localStream.current) {
      localStream.current.getTracks().forEach((track) => pc.addTrack(track, localStream.current));
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({ kind: 'ice', candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
      }
    };

    pc.ontrack = (event) => {
      if (remoteVideo.current && event.streams[0]) {
        remoteVideo.current.srcObject = event.streams[0];
        remoteVideo.current.play?.().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      setMedia((current) => ({ ...current, state: pc.connectionState }));
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        setMedia((current) => ({
          ...current,
          error: 'The network could not establish a direct media connection. A TURN relay may be needed.'
        }));
      }
    };

    pcRef.current = pc;
    return pc;
  }

  async function flushIce(pc) {
    const queued = pendingIce.current;
    pendingIce.current = [];
    for (const candidate of queued) {
      await addRemoteCandidate(pc, candidate);
    }
  }

  async function addRemoteCandidate(pc, candidate) {
    if (!candidate || typeof candidate.candidate !== 'string') {
      setMedia((current) => ({ ...current, error: 'Received an invalid remote ICE candidate.' }));
      return;
    }

    const remoteSdp = pc.remoteDescription?.sdp || '';
    const remoteMids = Array.from(remoteSdp.matchAll(/^a=mid:([^\r\n]+)$/gm), (match) => match[1].trim());
    const remoteUfrags = Array.from(
      remoteSdp.matchAll(/^a=ice-ufrag:([^\r\n]+)$/gm),
      (match) => match[1].trim()
    );
    const candidateUfrag =
      candidate.usernameFragment || candidate.candidate.match(/(?:^|\s)ufrag\s+([^\s]+)/)?.[1];

    if (
      (candidate.sdpMid != null && remoteMids.length && !remoteMids.includes(candidate.sdpMid)) ||
      (Number.isInteger(candidate.sdpMLineIndex) &&
        remoteMids.length &&
        (candidate.sdpMLineIndex < 0 ||
          candidate.sdpMLineIndex >= remoteMids.length ||
          (candidate.sdpMid != null && remoteMids[candidate.sdpMLineIndex] !== candidate.sdpMid))) ||
      (candidateUfrag && remoteUfrags.length && !remoteUfrags.includes(candidateUfrag))
    ) {
      return;
    }

    try {
      await pc.addIceCandidate(candidate);
    } catch (candidateError) {
      const mediaSection = candidate.sdpMid ?? candidate.sdpMLineIndex;
      setMedia((current) => ({
        ...current,
        error: `Could not apply ICE candidate${mediaSection == null ? '' : ` for media section ${mediaSection}`}: ${candidateError.message || 'Unknown ICE error.'}`
      }));
    }
  }

  async function startMedia(kind) {
    setMedia((current) => ({ ...current, state: 'starting', error: '' }));

    if (!navigator.mediaDevices?.getUserMedia) {
      setMedia((current) => ({ ...current, state: 'error', error: 'This browser cannot access a camera or mic.' }));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video' ? { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' } : false
      });

      localStream.current = stream;
      if (localVideo.current) {
        localVideo.current.srcObject = stream;
        localVideo.current.play?.().catch(() => {});
      }

      await api.updateSession(sessionId, 'mode', kind).catch(() => {});
      setSession((current) => (current ? { ...current, mode: kind } : current));

      const pc = buildPeer();
      setMedia({ state: 'connecting', error: '', mic: true, cam: kind === 'video' });

      if (isInitiator) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({ kind: 'offer', sdp: pc.localDescription });
      } else if (pendingOffer.current) {
        await pc.setRemoteDescription(pendingOffer.current);
        pendingOffer.current = null;
        await flushIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ kind: 'answer', sdp: pc.localDescription });
      }
    } catch (mediaError) {
      setMedia((current) => ({
        ...current,
        state: 'error',
        error:
          mediaError?.name === 'NotAllowedError'
            ? 'Camera or mic permission was blocked. You can keep using chat and the editor.'
            : 'No camera or mic was available. Chat still works.'
      }));
    }
  }

  function stopMedia() {
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    closePeer();
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    setMedia({ state: 'off', error: '', mic: true, cam: true });
    api.updateSession(sessionId, 'mode', 'chat').catch(() => {});
  }

  function toggleMic() {
    const track = localStream.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMedia((current) => ({ ...current, mic: track.enabled }));
  }

  function toggleCam() {
    const track = localStream.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMedia((current) => ({ ...current, cam: track.enabled }));
  }

  useEffect(() => {
    signalHandler.current = async (payload) => {
      if (String(payload.to) !== String(meId)) return;

      if (payload.kind === 'offer') {
        if (!localStream.current) {
          pendingOffer.current = payload.sdp;
          setMedia((current) => ({
            ...current,
            invite: true
          }));
          return;
        }

        const pc = pcRef.current || buildPeer();
        await pc.setRemoteDescription(payload.sdp);
        await flushIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ kind: 'answer', sdp: pc.localDescription });
        return;
      }

      if (payload.kind === 'answer') {
        const pc = pcRef.current;
        if (!pc) return;
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(payload.sdp);
          await flushIce(pc);
        }
        return;
      }

      if (payload.kind === 'ice') {
        const pc = pcRef.current;
        if (!pc || !pc.remoteDescription) {
          pendingIce.current.push(payload.candidate);
          return;
        }
        await addRemoteCandidate(pc, payload.candidate);
      }
    };
  }, [meId, peerId]);

  useEffect(() => () => {
    stopMedia();
    clearTimeout(codeTimer.current);
  }, []);

  // ── Session actions ───────────────────────────────────────────────────
  async function endSession() {
    try {
      await api.updateSession(sessionId, 'end');
      setSession((current) => (current ? { ...current, status: 'ended' } : current));
    } catch (endError) {
      setMedia((current) => ({ ...current, error: endError.message }));
    }
  }

  async function decideSession(action) {
    setDecisionBusy(true);
    setDecisionError('');
    try {
      const data = await api.updateSession(sessionId, action, action === 'accept' ? 'chat' : undefined);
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

  const mediaLive = ['starting', 'connecting', 'connected', 'stable'].includes(media.state);
  const peerInvite = Boolean(media.invite) || (!mediaLive && session.mode !== 'chat');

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
          <span className="sx-badge">{session.mode === 'chat' ? '💬 chat only' : session.mode === 'audio' ? '🎙 voice' : '🎥 video'}</span>
          <button type="button" className="sx-btn sx-btn--ghost" onClick={endSession}>
            End session
          </button>
          <a className="sx-btn sx-btn--ghost" href="dashboard.html">
            Leave
          </a>
        </div>
      </header>

      <div className="sx-room__grid">
        <section className="sx-room__media">
          <div className="sx-video-wrap">
            <video ref={remoteVideo} className="sx-video sx-video--remote" playsInline autoPlay />
            {!mediaLive && (
              <div className="sx-video__empty">
                <span className="sx-video__icon">🎥</span>
                <p className="sx-muted">Camera off — chat is always open.</p>
              </div>
            )}
            <video ref={localVideo} className="sx-video sx-video--local" playsInline muted autoPlay />
          </div>

          {peerInvite && !mediaLive && (
            <p className="sx-notice">
              {peer?.name} opened a {session.mode} call. Join whenever you are comfortable — or stay on chat.
            </p>
          )}

          {media.error && <p className="sx-error">{media.error}</p>}

          <div className="sx-media__actions">
            {!mediaLive ? (
              <>
                <button type="button" className="sx-btn sx-btn--primary" onClick={() => startMedia('video')}>
                  🎥 Join with video
                </button>
                <button type="button" className="sx-btn sx-btn--ghost" onClick={() => startMedia('audio')}>
                  🎙 Voice only
                </button>
                <span className="sx-muted sx-tiny">Staying on text chat is fine too.</span>
              </>
            ) : (
              <>
                <button type="button" className="sx-btn sx-btn--ghost" onClick={toggleMic}>
                  {media.mic ? '🎙 Mute' : '🔇 Unmute'}
                </button>
                <button type="button" className="sx-btn sx-btn--ghost" onClick={toggleCam}>
                  {media.cam ? '🎥 Camera off' : '📷 Camera on'}
                </button>
                <button type="button" className="sx-btn sx-btn--ghost" onClick={stopMedia}>
                  Leave call
                </button>
                <span className="sx-muted sx-tiny">connection: {media.state}</span>
              </>
            )}
          </div>
        </section>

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
            <button type="button" className="sx-link" onClick={() => setShowBoard((open) => !open)}>
              {showBoard ? 'Hide whiteboard' : 'Open whiteboard'}
            </button>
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

      {showBoard && (
        <Whiteboard
          strokes={strokes}
          tool={tool}
          onTool={setTool}
          onStroke={(stroke) => post('stroke', stroke).catch(() => {})}
          onClear={() => post('clear', {}).catch(() => {})}
        />
      )}
    </div>
  );
}

/*
 * A tiny shared whiteboard: each finished stroke is one event, so both people
 * see the same drawing without a canvas-sync service.
 */
function Whiteboard({ strokes, tool, onTool, onStroke, onClear }) {
  const canvasRef = useRef(null);
  const [current, setCurrent] = useState(null);

  const all = current ? [...strokes, current] : strokes;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    all.forEach((stroke) => {
      if (!stroke.points?.length) return;
      ctx.beginPath();
      ctx.strokeStyle = stroke.color || '#38bdf8';
      ctx.lineWidth = stroke.width || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      stroke.points.forEach(([px, py], index) => {
        const x = px * rect.width;
        const y = py * rect.height;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }, [all.length, strokes, current]);

  function point(event) {
    const rect = canvasRef.current.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    ];
  }

  function down(event) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setCurrent({
      points: [point(event)],
      color: tool === 'eraser' ? '#0b1220' : '#38bdf8',
      width: tool === 'eraser' ? 18 : 3
    });
  }

  function move(event) {
    if (!current) return;
    setCurrent({ ...current, points: [...current.points, point(event)] });
  }

  function up() {
    if (!current) return;
    if (current.points.length > 1) onStroke(current);
    setCurrent(null);
  }

  return (
    <section className="sx-board">
      <div className="sx-room__section-head">
        <span className="sx-label">WHITEBOARD</span>
        <div className="sx-board__tools">
          <button type="button" className={`sx-tab ${tool === 'pen' ? 'sx-tab--active' : ''}`} onClick={() => onTool('pen')}>
            Pen
          </button>
          <button type="button" className={`sx-tab ${tool === 'eraser' ? 'sx-tab--active' : ''}`} onClick={() => onTool('eraser')}>
            Eraser
          </button>
          <button type="button" className="sx-link" onClick={onClear}>
            Clear
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="sx-board__canvas"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
    </section>
  );
}
