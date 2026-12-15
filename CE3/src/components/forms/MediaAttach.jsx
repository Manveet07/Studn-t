import { useEffect, useRef, useState } from 'react';
import { api, fileUrl } from '../../services/bridge.js';
import { MAX_ATTACHMENTS, MAX_BYTES, captureFrame, formatBytes, prepareImage } from '../../utils/media.js';

/*
 * Attach control: pick a file or take a photo, upload immediately, keep only the
 * attachment record. The parent receives finished records, so a submit can never
 * be blocked by an upload that has not finished yet.
 */
export default function MediaAttach({ value, onChange, disabled = false }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  const full = value.length >= MAX_ATTACHMENTS;

  async function upload(file) {
    if (!file) return;

    if (value.length >= MAX_ATTACHMENTS) {
      setError(`You can attach up to ${MAX_ATTACHMENTS} files.`);
      return;
    }

    if (file.size > MAX_BYTES) {
      setError(`${file.name || 'That file'} is larger than 10 MB.`);
      return;
    }

    setError('');
    setBusy((n) => n + 1);

    try {
      const prepared = await prepareImage(file);
      const { attachment } = await api.uploadFile(prepared);
      onChange([...value, attachment]);
    } catch (uploadError) {
      setError(uploadError.message || 'Upload failed.');
    } finally {
      setBusy((n) => n - 1);
    }
  }

  function removeAt(index) {
    onChange(value.filter((_, i) => i !== index));
  }

  return (
    <div className="sx-attach">
      <div className="sx-attach__row">
        <button
          type="button"
          className="sx-chip-btn"
          disabled={disabled || full}
          onClick={() => inputRef.current?.click()}
        >
          📎 Attach
        </button>
        <button
          type="button"
          className="sx-chip-btn"
          disabled={disabled || full}
          onClick={() => setCameraOpen(true)}
        >
          📷 Camera
        </button>
        {busy > 0 && <span className="sx-muted">Uploading…</span>}
        {!full && <span className="sx-muted">{MAX_ATTACHMENTS - value.length} left · 10 MB max</span>}
      </div>

      <input
        ref={inputRef}
        type="file"
        hidden
        accept="image/*,application/pdf,audio/*,video/mp4,video/webm"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          upload(file);
        }}
      />

      {value.length > 0 && (
        <ul className="sx-attach__list">
          {value.map((attachment, index) => (
            <li key={attachment.id} className="sx-attach__item">
              {attachment.kind === 'image' ? (
                <img src={fileUrl(attachment.url)} alt={attachment.originalName || 'attached image'} />
              ) : (
                <span className="sx-attach__doc">📄</span>
              )}
              <span className="sx-attach__name" title={attachment.originalName}>
                {attachment.originalName || 'file'}
              </span>
              <span className="sx-muted">{formatBytes(attachment.size)}</span>
              <button type="button" className="sx-attach__remove" onClick={() => removeAt(index)} aria-label="Remove attachment">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="sx-error">{error}</p>}

      {cameraOpen && (
        <CameraPanel
          onClose={() => setCameraOpen(false)}
          onCapture={async (file) => {
            setCameraOpen(false);
            await upload(file);
          }}
        />
      )}
    </div>
  );
}

/*
 * Front/back camera capture. Users are on phones, so the facing-mode toggle is
 * the whole point: a textbook page needs the rear camera, a face needs the front.
 */
function CameraPanel({ onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      setReady(false);
      stop();

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser has no camera access.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 } },
          audio: false
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setReady(true);
        setError('');
      } catch (mediaError) {
        setError(
          mediaError?.name === 'NotAllowedError'
            ? 'Camera permission was blocked. Allow it, or attach a file instead.'
            : 'No camera found. Attach a file instead.'
        );
      }
    }

    function stop() {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    start();

    return () => {
      cancelled = true;
      stop();
    };
  }, [facing]);

  async function shoot() {
    try {
      const file = await captureFrame(videoRef.current);
      onCapture(file);
    } catch (captureError) {
      setError(captureError.message);
    }
  }

  return (
    <div className="sx-camera" role="dialog" aria-label="Take a photo">
      <div className="sx-camera__box">
        <video ref={videoRef} className="sx-camera__video" playsInline muted />
        {!ready && !error && <p className="sx-muted sx-camera__hint">Starting camera…</p>}
        {error && <p className="sx-error sx-camera__hint">{error}</p>}
        <div className="sx-camera__actions">
          <button type="button" className="sx-btn sx-btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="sx-btn sx-btn--ghost"
            onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
          >
            🔄 Flip
          </button>
          <button type="button" className="sx-btn sx-btn--primary" onClick={shoot} disabled={!ready}>
            Capture
          </button>
        </div>
      </div>
    </div>
  );
}
