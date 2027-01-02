// What the CSS in styles/motion.css can't do by itself. Nothing here is waited for.

export const prefersStill = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Whether anyone has touched or typed yet: what is there on arrival doesn't move
let acted = false;
export const hasActed = (): boolean => acted;
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => (acted = true), { capture: true, once: true });
}

// When the note gives way to the list on a phone, React takes it off the page at once. A copy of it,
// scrolled the same, rides along as the page slides out; there is no copy if the page stays.
export const keepWhileLeaving = (view: HTMLElement): void => {
  const pane = view.parentElement;
  if (!pane) return;
  const { scrollTop } = view;
  const copy = view.cloneNode(true) as HTMLElement;
  // Runs after React is done: by then the pane knows whether it is on its way out
  queueMicrotask(() => {
    if (view.isConnected || !pane.isConnected || !pane.matches('[data-away]')) return;
    copy.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
    copy.dataset.leaving = '';
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    pane.append(copy);
    copy.scrollTop = scrollTop;
    const sliding = pane.getAnimations().map((animation) => animation.finished);
    void Promise.allSettled(sliding).then(() => copy.remove());
  });
};

// Where the browser has already animated going back, as when swiping on a phone, don't do it again
window.addEventListener('popstate', (e) => {
  if (!e.hasUAVisualTransition) return;
  const root = document.documentElement;
  root.dataset.snap = '';
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.snap));
});
