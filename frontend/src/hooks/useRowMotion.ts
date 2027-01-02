import { useLayoutEffect, useRef } from 'react';
import { prefersStill } from '../lib/motion';

type Place = { el: HTMLElement; top: number };

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
// With more rows than this, narrowing a search moves them at once: a moving row costs a restyle of
// the list on every frame, and the typing comes first
const CROWDED = 150;

// Lets the list show what happened to it: a row glides to its new place, a new one slides in, and a
// deleted one slides out. Everything marked `data-motion` inside `box` takes part. The rows are where
// they belong from the start, so a click or the next keystroke never waits.
export const useRowMotion = (
  box: React.RefObject<HTMLElement | null>,
  // Changes whenever the rows or their order do
  order: string,
  {
    searching,
    hidden,
  }: {
    // Rows come and go with what's typed, which is no reason to make a show of it
    searching: boolean;
    // Out of sight on a phone: what happens meanwhile is shown when the list is back
    hidden: boolean;
  },
) => {
  const last = useRef<{ places: Map<string, Place>; searching: boolean } | null>(null);

  useLayoutEffect(() => {
    const root = box.current;
    if (!root || hidden) return;
    const places = new Map<string, Place>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-motion]')) {
      places.set(el.dataset.motion ?? '', { el, top: el.offsetTop });
    }
    const before = last.current;
    // The first rows to arrive are simply there
    last.current = places.size ? { places, searching } : before;
    if (!before) return;

    const still = prefersStill();
    const filtering = searching || before.searching;
    if (filtering && Math.max(places.size, before.places.size) > CROWDED) return;
    const inView = (top: number) =>
      top > root.scrollTop - 100 && top < root.scrollTop + root.clientHeight;

    for (const [key, { el, top }] of places) {
      if (!inView(top) && !inView(before.places.get(key)?.top ?? top)) continue;
      const was = before.places.get(key)?.top;
      if (was === undefined) {
        const from = filtering || still ? '0 0' : '-1.5rem 0';
        el.animate([{ opacity: 0, translate: from }, {}], { duration: 220, easing: EASE });
      } else if (was !== top && !still) {
        // Added to whatever the row is still doing, so that typing fast doesn't make it jump
        el.animate([{ translate: `0 ${was - top}px` }, { translate: '0 0' }], {
          duration: 240,
          easing: EASE,
          composite: 'add',
        });
      }
    }

    if (filtering || still) return;
    for (const [key, { el, top }] of before.places) {
      if (places.has(key) || !inView(top)) continue;
      const copy = el.cloneNode(true) as HTMLElement;
      delete copy.dataset.motion;
      copy.querySelectorAll('[data-note-link]').forEach((a) => a.removeAttribute('data-note-link'));
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      copy.style.cssText = `position:absolute;top:${top}px;left:0.5rem;right:0;list-style:none`;
      root.append(copy);
      const leave = copy.animate([{}, { opacity: 0, translate: '-2rem 0' }], {
        duration: 180,
        easing: 'ease-in',
        fill: 'forwards',
      });
      void leave.finished.finally(() => copy.remove()).catch(() => {});
    }
  }, [box, order, searching, hidden]);
};
