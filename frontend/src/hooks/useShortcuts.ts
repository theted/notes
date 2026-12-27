import { useEffect } from 'react';
import { useStable } from './useStable';

export type ShortcutTargets = {
  enabled: boolean;
  // A note is open, not just previewed next to the list
  onNote: boolean;
  isEditing: () => boolean;
  search: () => void;
  newNote: () => void;
  edit: () => void;
  finish: () => void;
  askDelete: () => void;
  firstRow: () => void;
  step: (by: 1 | -1) => void;
  back: () => void;
  clearSearch: () => boolean;
  help: () => void;
};

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest('input:not([type=checkbox]), textarea, select') !== null;

const hasSelection = (): boolean => {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.selectionStart !== el.selectionEnd;
  }
  return !window.getSelection()?.isCollapsed;
};

// The shortcuts that work everywhere in an open notebook. The list, the editor and the menus see
// their own keys first and prevent or stop what they handle.
export const useShortcuts = (to: ShortcutTargets) => {
  const onKeyDown = useStable((e: KeyboardEvent) => {
    if (!to.enabled || e.defaultPrevented || e.isComposing) return;
    if (document.querySelector('dialog[open]')) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key.toLowerCase();
    const run = (action: () => void) => {
      e.preventDefault();
      action();
    };

    if (mod) {
      if (key === ' ') {
        run(to.isEditing() ? to.finish : to.onNote ? to.edit : to.newNote);
      } else if (key === 'i' || key === 'k') run(to.search);
      // Everything is saved already or about to be; this keeps the browser's dialog away
      else if (key === 's') run(() => window.dispatchEvent(new Event('notes:save')));
      else if (key === 'x' && !to.isEditing() && !hasSelection()) {
        run(to.onNote ? to.askDelete : to.firstRow);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (to.isEditing()) run(to.finish);
      else if (to.onNote) run(to.back);
      else if (!to.clearSearch() && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return;
    }

    if (e.altKey || isTyping(e.target)) return;
    if (key === '/') run(to.search);
    else if (key === '?') run(to.help);
    else if (key === 'n') run(to.newNote);
    else if (key === 'e') run(to.edit);
    else if (key === 'j') run(() => to.step(1));
    else if (key === 'k') run(() => to.step(-1));
    else if (e.key === 'ArrowLeft' && to.onNote && !scrollsSideways(e.target)) run(to.back);
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKeyDown]);
};

// A wide table or code block uses the arrow keys itself
const scrollsSideways = (target: EventTarget | null): boolean => {
  const box = target instanceof Element ? target.closest('pre, .table') : null;
  return !!box && box.scrollWidth > box.clientWidth;
};
