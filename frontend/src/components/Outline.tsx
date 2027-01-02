import React, { useEffect, useState } from 'react';
import { cn } from '../lib/utils';

type Props = {
  headings: readonly HTMLElement[];
  scroller: React.RefObject<HTMLElement | null>;
};

const goTo = (heading: HTMLElement) => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  heading.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
};

const Links = ({ headings, current }: { headings: readonly HTMLElement[]; current?: number }) => (
  <ul>
    {headings.map((heading, i) => (
      <li key={i}>
        <button
          type="button"
          aria-current={i === current ? 'true' : undefined}
          onClick={() => goTo(heading)}
          className={cn(
            'w-full truncate rounded-md py-1 pr-2 text-left hover:text-ink',
            heading.tagName === 'H3' ? 'pl-5' : 'pl-2',
            i === current ? 'font-semibold text-ink' : 'text-soft',
          )}
        >
          {heading.textContent}
        </button>
      </li>
    ))}
  </ul>
);

// The headings of a long note, beside it where there's room and folded up above it where there isn't
const Outline = ({ headings, scroller }: Props) => {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const line = el.getBoundingClientRect().top + 120;
        const passed = headings.filter((h) => h.getBoundingClientRect().top <= line).length;
        setCurrent(Math.max(0, passed - 1));
      });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', update);
    };
  }, [headings, scroller]);

  return (
    <>
      <nav
        aria-label="Contents"
        className="absolute inset-y-0 left-full hidden w-[min(13rem,16vw)] pl-10 text-sm wide:block"
      >
        <div className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto">
          <Links headings={headings} current={current} />
        </div>
      </nav>
      <details className="folds mt-3 text-[0.9375rem] wide:hidden">
        <summary className="w-fit rounded-md py-1 text-soft hover:text-ink">Contents</summary>
        <Links headings={headings} />
      </details>
    </>
  );
};

export default Outline;
