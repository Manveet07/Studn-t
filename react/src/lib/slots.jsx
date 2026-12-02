/*
 * Slots — how React enters the existing pages.
 *
 * A vanilla page marks a container with data-react-slot="name"; this observer
 * mounts the matching component into it and unmounts it again when the legacy
 * code re-renders that part of the DOM (the doubt panel does exactly that on
 * every open). The pages keep owning their markup, React owns only the slots.
 */

import { createRoot } from 'react-dom/client';
import DoubtExtras from '../components/DoubtExtras.jsx';
import DoubtWorkspace from '../components/DoubtWorkspace.jsx';

const REGISTRY = {
  'doubt-extras': () => <DoubtExtras />,
  'doubt-workspace': (el) => <DoubtWorkspace doubtId={el.dataset.doubtId || ''} />
};

const mounted = new Map();
let scheduled = false;

function reconcile() {
  scheduled = false;

  document.querySelectorAll('[data-react-slot]').forEach((el) => {
    if (mounted.has(el)) return;
    const factory = REGISTRY[el.dataset.reactSlot];
    if (!factory) return;

    const root = createRoot(el);
    root.render(factory(el));
    mounted.set(el, root);
  });

  for (const [el, root] of mounted) {
    if (el.isConnected) continue;
    root.unmount();
    mounted.delete(el);
  }
}

export function startSlots() {
  reconcile();

  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    // A timer rather than requestAnimationFrame: rAF is paused in background
    // tabs, which would leave newly rendered slots empty until the tab is shown.
    setTimeout(reconcile, 0);
  });

  observer.observe(document.body, { childList: true, subtree: true });
}
