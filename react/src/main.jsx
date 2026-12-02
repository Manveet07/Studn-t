import { createRoot } from 'react-dom/client';
import Shell from './Shell.jsx';
import RoomApp from './components/RoomApp.jsx';
import { currentPage, isSignedIn } from './lib/bridge.js';
import { startSlots } from './lib/slots.jsx';
import './styles/island.css';

/*
 * Island bootstrap.
 *
 * Two entry surfaces, one bundle:
 *   room.html         → the live co-code room owns the whole page
 *   any other page    → the island host (dock) plus React slots inside the
 *                       existing markup, mounted by lib/slots.jsx
 *
 * Existing pages keep their own scripts and markup; this file only adds.
 */

const HOST_ID = 'studnt-react-root';
const ROOM_ID = 'studnt-room-root';

function mountShell() {
  if (document.getElementById(HOST_ID)) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('data-studnt-react', 'mount');
  document.body.appendChild(host);

  createRoot(host).render(<Shell />);
}

function mountRoom() {
  const root = document.getElementById(ROOM_ID);
  if (!root || root.dataset.mounted === 'true') return;

  root.dataset.mounted = 'true';
  createRoot(root).render(<RoomApp />);
}

function mount() {
  if (document.getElementById(ROOM_ID)) {
    mountRoom();
  } else {
    mountShell();
    startSlots();
  }

  document.documentElement.dataset.studntReact = 'ready';
  window.__STUDNT_REACT__ = {
    version: __ISLAND_VERSION__,
    page: currentPage(),
    signedIn: isSignedIn(),
    mountedAt: Date.now()
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
  mount();
}
