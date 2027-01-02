import { useEffect, useReducer } from 'react';
import { useToast } from '../components/toast';
import { DRAFT_SETTLED_MS } from '../lib/drafts';
import { flushAll, hasOwnText, hasUnsavedHere, recoverDrafts } from '../lib/session';
import { onTabClosed } from '../lib/tabs';
import { useStable } from './useStable';

// Looks after text the server doesn't have: saves what closed tabs left behind, and what's being
// written here when this tab is about to go away
export const useDraftUpkeep = (isAuthed: boolean, openId: number | 'new' | null) => {
  const show = useToast();

  // Text that closed tabs left behind is saved
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const recover = useStable(async () => {
    const { saved, differing } = await recoverDrafts();
    if (saved.length) {
      show({
        title: 'Saved text you left on this device:',
        description: `${saved.map((title) => `“${title}”`).join(', ')}.`,
      });
    }
    // The note that is open shows both versions itself
    if (openId !== null && hasOwnText(openId)) redraw();
    const [other] = differing.filter(({ id }) => id !== openId);
    if (other) {
      show({
        title: `“${other.title}” has text on this device that differs from the saved note.`,
        description: 'Open it to choose.',
      });
    }
  });
  useEffect(() => {
    if (!isAuthed) return;
    const again = () => void recover();
    const onShown = () => document.visibilityState === 'visible' && again();
    again();
    // Where the browser can't say which tabs are open, fresh drafts have to wait first
    const timer = window.setTimeout(again, DRAFT_SETTLED_MS + 5_000);
    const unsubscribe = onTabClosed(again);
    document.addEventListener('visibilitychange', onShown);
    window.addEventListener('online', again);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', onShown);
      window.removeEventListener('online', again);
    };
  }, [isAuthed, recover]);

  // The last chance to save before the tab goes away. While something isn't saved, the browser asks.
  useEffect(() => {
    const save = () => void flushAll();
    const onHidden = () => document.visibilityState === 'hidden' && save();
    const ask = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedHere()) return;
      save();
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('beforeunload', ask);
    window.addEventListener('pagehide', save);
    window.addEventListener('notes:save', save);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('beforeunload', ask);
      window.removeEventListener('pagehide', save);
      window.removeEventListener('notes:save', save);
    };
  }, []);
};
