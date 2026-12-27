import type { Edit } from './editing';

// Applies an edit the way typing does, so Ctrl+Z takes it back and React sees an input event.
// execCommand is old, but still the only way to edit a textarea without losing its undo history.
export const applyEdit = (el: HTMLTextAreaElement, { from, to, insert, select }: Edit): void => {
  el.focus();
  el.setSelectionRange(from, to);
  const done = document.execCommand(insert ? 'insertText' : 'delete', false, insert);
  if (!done && from !== to + insert.length) {
    el.setRangeText(insert, from, to, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.setSelectionRange(select.start, select.end);
};
