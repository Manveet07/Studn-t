import SessionDock from './components/SessionDock.jsx';
import { currentPage, isSignedIn } from './lib/bridge.js';

/*
 * Shell — what the island renders on the existing pages.
 *
 * Today that is the live-session dock on the dashboard. Everything else the
 * React layer adds lives in slots inside the page markup, so mounting this can
 * never move or restyle the existing layout.
 */
export default function Shell() {
  const page = currentPage();

  if (!isSignedIn()) return null;
  if (page !== 'dashboard.html') return null;

  return <SessionDock />;
}
