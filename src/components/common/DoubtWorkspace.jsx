import { useCallback, useEffect, useMemo, useState } from 'react';
import MediaAttach from '../forms/MediaAttach.jsx';
import { api, currentUser, fileUrl, getToken } from '../../services/bridge.js';
import { formatBytes } from '../../utils/media.js';

/*
 * The React panel inside the existing doubt detail view.
 *
 * It owns everything the new features need: the doubt's photos and files, the
 * co-code flag with its live-session request, and the answer composer that can
 * post either prose or a code solution. The legacy reply thread above it keeps
 * working untouched.
 */
export default function DoubtWorkspace({ doubtId }) {
  const [doubt, setDoubt] = useState(null);
  const [replies, setReplies] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [meId, setMeId] = useState(() => currentUser()?.id || null);

  const [tab, setTab] = useState('answer');
  const [text, setText] = useState('');
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [files, setFiles] = useState([]);
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState('');

  const [note, setNote] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [liveNotice, setLiveNotice] = useState('');

  const load = useCallback(async () => {
    if (!doubtId) return;
    setLoading(true);
    try {
      const data = await api.getDoubt(doubtId);
      setDoubt(data.doubt);
      setReplies(data.replies || []);
      setError('');
    } catch (loadError) {
      setError(loadError.message || 'Could not load this doubt.');
    } finally {
      setLoading(false);
    }
  }, [doubtId]);

  useEffect(() => {
    load();
  }, [load]);

  // The local cache can be stale or from another device; the API is the truth
  // for "am I the author".
  useEffect(() => {
    if (!getToken()) return;
    api.me().then((data) => setMeId(data.user?.id || data.user?._id || null)).catch(() => {});
  }, []);

  const isAuthor = Boolean(doubt && meId && String(doubt.author?.id) === String(meId));
  const codeAnswers = useMemo(() => replies.filter((reply) => reply.kind === 'code'), [replies]);

  async function postAnswer(event) {
    event.preventDefault();
    setNotice('');

    const isCode = tab === 'code';

    if (isCode && !code.trim()) {
      setNotice('Write the solution before posting.');
      return;
    }
    if (!isCode && !text.trim()) {
      setNotice('Write an answer before posting.');
      return;
    }

    setPosting(true);
    try {
      await api.addReply(doubtId, {
        kind: isCode ? 'code' : 'text',
        text: text.trim(),
        code: isCode ? code : '',
        language: isCode ? language : '',
        attachmentIds: files.map((file) => file.id)
      });

      setText('');
      setCode('');
      setFiles([]);
      setNotice('Posted.');
      await load();
    } catch (postError) {
      setNotice(postError.message || 'Could not post that answer.');
    } finally {
      setPosting(false);
    }
  }

  async function requestLive() {
    setRequesting(true);
    setLiveNotice('');
    try {
      await api.requestSession(doubtId, note.trim());
      setNote('');
      setLiveNotice('Request sent. You will get a notification when it is accepted.');
    } catch (requestError) {
      setLiveNotice(requestError.message || 'Could not send that request.');
    } finally {
      setRequesting(false);
    }
  }

  if (loading && !doubt) {
    return <div className="sx-panel sx-muted">Loading doubt workspace…</div>;
  }

  if (error) {
    return (
      <div className="sx-panel">
        <p className="sx-error">{error}</p>
        <button type="button" className="sx-btn sx-btn--ghost" onClick={load}>
          Retry
        </button>
      </div>
    );
  }

  if (!doubt) return null;

  return (
    <div className="sx-workspace">
      <div className="sx-workspace__head">
        <span className="sx-label">MEDIA &amp; LIVE HELP</span>
        {doubt.coCode && <span className="sx-badge sx-badge--bug">🐞 CO-CODE</span>}
      </div>

      {doubt.attachments?.length > 0 && (
        <ul className="sx-gallery">
          {doubt.attachments.map((attachment) => (
            <li key={attachment.id}>
              <a href={fileUrl(attachment.url)} target="_blank" rel="noreferrer" className="sx-gallery__item">
                {attachment.kind === 'image' ? (
                  <img src={fileUrl(attachment.url)} alt={attachment.originalName || 'attachment'} />
                ) : (
                  <span className="sx-gallery__doc">📄 {attachment.originalName || 'file'}</span>
                )}
                <span className="sx-muted sx-tiny">{formatBytes(attachment.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {!isAuthor && (
        <div className="sx-live">
          <div className="sx-live__head">
            <strong>Need to talk it through?</strong>
            <span className="sx-muted"> Request a live co-code session with the author.</span>
          </div>
          <input
            className="sx-input"
            value={note}
            maxLength={300}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional note: what should you two look at together?"
          />
          <div className="sx-live__row">
            <button type="button" className="sx-btn sx-btn--primary" onClick={requestLive} disabled={requesting}>
              {requesting ? 'Sending…' : 'Request live session'}
            </button>
            <span className="sx-muted sx-tiny">Use chat and shared code in the live room.</span>
          </div>
          {liveNotice && <p className="sx-notice">{liveNotice}</p>}
        </div>
      )}

      {isAuthor && (
        <p className="sx-muted sx-tiny">
          Helpers can request a live session from this doubt. Accept or decline it in the 🟢 Live panel on the
          dashboard.
        </p>
      )}

      <div className="sx-answers">
        <div className="sx-answers__head">
          <span className="sx-label">CODE ANSWERS ({codeAnswers.length})</span>
          <button type="button" className="sx-link" onClick={load}>
            Refresh
          </button>
        </div>

        {codeAnswers.length === 0 && <p className="sx-muted">No code answers yet.</p>}

        {codeAnswers.map((reply) => (
          <article key={reply.id} className="sx-answer">
            <header className="sx-answer__head">
              <span className="sx-answer__author">
                <span className="sx-avatar">{(reply.author?.name || '?').charAt(0).toUpperCase()}</span>
                {reply.author?.name || 'Student'}
              </span>
              <span className="sx-badge">{reply.language || 'code'}</span>
            </header>
            {reply.text && <p className="sx-answer__text">{reply.text}</p>}
            <pre className="sx-code">
              <code>{reply.code}</code>
            </pre>
            <div className="sx-answer__foot">
              <button
                type="button"
                className="sx-link"
                onClick={() => navigator.clipboard?.writeText(reply.code || '').catch(() => {})}
              >
                Copy code
              </button>
              {reply.attachments?.map((attachment) => (
                <a key={attachment.id} className="sx-link" href={fileUrl(attachment.url)} target="_blank" rel="noreferrer">
                  {attachment.kind === 'image' ? '📷' : '📄'} {attachment.originalName || 'file'}
                </a>
              ))}
            </div>
          </article>
        ))}
      </div>

      <form className="sx-composer" onSubmit={postAnswer}>
        <div className="sx-tabs">
          <button
            type="button"
            className={`sx-tab ${tab === 'answer' ? 'sx-tab--active' : ''}`}
            onClick={() => setTab('answer')}
          >
            Answer
          </button>
          <button
            type="button"
            className={`sx-tab ${tab === 'code' ? 'sx-tab--active' : ''}`}
            onClick={() => setTab('code')}
          >
            Code answer
          </button>
        </div>

        {tab === 'code' && (
          <div className="sx-composer__lang">
            <label className="sx-muted sx-tiny" htmlFor={`lang-${doubtId}`}>
              Language
            </label>
            <select id={`lang-${doubtId}`} className="sx-select" value={language} onChange={(event) => setLanguage(event.target.value)}>
              {['javascript', 'python', 'java', 'c', 'cpp', 'csharp', 'sql', 'html', 'css', 'bash', 'other'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        )}

        <textarea
          className="sx-textarea"
          rows={tab === 'code' ? 2 : 3}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={tab === 'code' ? 'Short explanation (optional)…' : 'Write an answer…'}
        />

        {tab === 'code' && (
          <textarea
            className="sx-textarea sx-textarea--code"
            rows={8}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Paste the working solution…"
            spellCheck={false}
          />
        )}

        <MediaAttach value={files} onChange={setFiles} disabled={posting} />

        {notice && <p className="sx-notice">{notice}</p>}

        <div className="sx-composer__foot">
          <button type="submit" className="sx-btn sx-btn--primary" disabled={posting}>
            {posting ? 'Posting…' : tab === 'code' ? 'Post code answer' : 'Post answer'}
          </button>
        </div>
      </form>
    </div>
  );
}
