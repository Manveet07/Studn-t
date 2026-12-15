import { useEffect, useState } from 'react';
import SessionDock from '../components/layout/SessionDock.jsx';
import { startSlots } from '../components/common/slots.jsx';

function extractBody(template) {
  const body = template.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '';
  return body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

export default function LegacyPage({ template, bodyClass, loadPage, withSessionDock = false }) {
  const [loadError, setLoadError] = useState('');
  const html = extractBody(template);

  useEffect(() => {
    document.body.className = bodyClass;
    let active = true;

    Promise.resolve()
      .then(loadPage)
      .then(() => {
        if (active && bodyClass.includes('dashboard')) startSlots();
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'This page could not be initialized.');
      });

    return () => {
      active = false;
      document.body.className = '';
    };
  }, [bodyClass, loadPage]);

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      {withSessionDock && <SessionDock />}
      {loadError && <p className="sx-error" role="alert">{loadError}</p>}
    </>
  );
}
