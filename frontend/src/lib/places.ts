import type { Element as HastElement, Root } from 'hast';
import { sourceOffset } from './editing';

// Marks every block with its place in the markdown (data-at), and every task box with the place of
// its list item (data-task). That's how a double-click finds its way into the editor and a tick
// into the text.
export const rehypePlaces = () => (tree: Root) => {
  const visit = (node: HastElement, task?: number) => {
    const at = node.position?.start.offset;
    if (at !== undefined) node.properties.dataAt = at;
    const inTask = node.tagName === 'li' ? at : task;
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (child.tagName === 'input' && inTask !== undefined) child.properties.dataTask = inTask;
      visit(child, inTask);
    }
  };
  for (const child of tree.children) if (child.type === 'element') visit(child);
};

type Caret = { node: Node; offset: number };

const caretAt = (x: number, y: number): Caret | null => {
  if (document.caretPositionFromPoint) {
    const hit = document.caretPositionFromPoint(x, y);
    return hit && { node: hit.offsetNode, offset: hit.offset };
  }
  // Safari before 26
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
};

const blockOf = (node: Node): HTMLElement | null =>
  (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-at]') ?? null;

// The place in the markdown under a point on the page
export const offsetFromPoint = (source: string, x: number, y: number): number | null => {
  const caret = caretAt(x, y);
  const block = caret && blockOf(caret.node);
  if (!caret || !block) return null;
  const before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(caret.node, caret.offset);
  return sourceOffset(source, Number(block.dataset.at), before.toString());
};

// The first block that starts below a height on the screen, to keep the reader's place
export const blockBelow = (root: HTMLElement, top: number): { at: number; top: number } | null => {
  for (const block of root.querySelectorAll<HTMLElement>('[data-at]')) {
    const box = block.getBoundingClientRect();
    if (box.top >= top) return { at: Number(block.dataset.at), top: box.top };
  }
  return null;
};

// The last block that starts at or before a place in the markdown
export const blockAt = (root: HTMLElement, at: number): HTMLElement | null => {
  let found: HTMLElement | null = null;
  for (const block of root.querySelectorAll<HTMLElement>('[data-at]')) {
    if (Number(block.dataset.at) > at) break;
    found = block;
  }
  return found;
};

// How far down inside a textarea a place in its text is, measured on an invisible copy
export const caretTop = (el: HTMLTextAreaElement, at: number): number => {
  const style = getComputedStyle(el);
  const copy = document.createElement('div');
  for (const name of ['font', 'letterSpacing', 'padding', 'overflowWrap'] as const) {
    copy.style[name] = style[name];
  }
  Object.assign(copy.style, {
    position: 'absolute',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    boxSizing: 'border-box',
    width: `${el.clientWidth}px`,
  });
  copy.textContent = el.value.slice(0, at);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  copy.append(marker);
  document.body.append(copy);
  const top = marker.offsetTop;
  copy.remove();
  return top;
};
