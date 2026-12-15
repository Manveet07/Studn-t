import { useEffect, useState } from 'react';
import MediaAttach from './MediaAttach.jsx';
import { resetDraft, setDraft } from '../../utils/draft.js';

/*
 * The two new inputs on the existing "Post a Doubt" form.
 *
 * The form itself stays vanilla: this island lives in a slot inside it and
 * publishes its value to the shared draft, which dashboard.js reads on submit.
 */
export default function DoubtExtras() {
  const [coCode, setCoCode] = useState(false);
  const [attachments, setAttachments] = useState([]);

  // The modal is reused for every doubt, so a fresh open starts clean.
  useEffect(() => {
    const onOpen = () => {
      setCoCode(false);
      setAttachments([]);
      resetDraft();
    };

    document.addEventListener('studnt:modal-open', onOpen);
    return () => document.removeEventListener('studnt:modal-open', onOpen);
  }, []);

  function toggle(next) {
    setCoCode(next);
    setDraft({ coCode: next });
  }

  function changeAttachments(next) {
    setAttachments(next);
    setDraft({ attachmentIds: next.map((a) => a.id) });
  }

  return (
    <div className="sx-extras">
      <label className="sx-toggle">
        <input type="checkbox" checked={coCode} onChange={(event) => toggle(event.target.checked)} />
        <span className="sx-toggle__mark">🐞</span>
        <span>
          <strong>Co-code doubt</strong>
          <span className="sx-muted"> — needs debugging help; shows a 🐞 badge in the pool and can go live.</span>
        </span>
      </label>

      <div className="sx-extras__label">Screenshots / files</div>
      <MediaAttach value={attachments} onChange={changeAttachments} />

      {attachments.length === 0 && (
        <p className="sx-muted sx-tiny">Photos are resized before upload; everything stays under 10 MB.</p>
      )}
    </div>
  );
}
