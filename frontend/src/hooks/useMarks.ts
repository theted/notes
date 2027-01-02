import { useEffect } from 'react';
import { findSpans } from '../lib/marks';

// Marks matches with the CSS Custom Highlight API: it paints ranges without touching the DOM that
// React manages. Browsers without it simply show the note unmarked.
export const useMarks = (
  ref: React.RefObject<HTMLElement | null>,
  content: string,
  terms: readonly string[] | undefined,
) => {
  const key = terms?.join('\n') ?? '';
  useEffect(() => {
    const root = ref.current;
    if (!root || !key || !('highlights' in CSS)) return;
    const wanted = key.split('\n');
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && ranges.length < 1000; node = walker.nextNode()) {
      for (const { start, end } of findSpans(node.nodeValue ?? '', wanted)) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, end);
        ranges.push(range);
      }
    }
    CSS.highlights.set('found', new Highlight(...ranges));
    // Deep in a long note the match would be out of sight
    const first = ranges[0]?.getBoundingClientRect();
    if (first && first.top > window.innerHeight * 0.8) {
      ranges[0].startContainer.parentElement?.scrollIntoView({ block: 'center' });
    }
    return () => void CSS.highlights.delete('found');
  }, [ref, content, key]);
};
