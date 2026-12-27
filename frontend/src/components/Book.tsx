import React, { useEffect, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Note } from '../api';
import { useAuth } from '../auth/AuthContext';
import { useWide } from '../hooks/useMedia';
import { useNoteList } from '../hooks/useNoteList';
import { useShortcuts } from '../hooks/useShortcuts';
import { useStable } from '../hooks/useStable';
import { useVoiceCycle } from '../hooks/useVoiceCycle';
import { DRAFT_SETTLED_MS } from '../lib/drafts';
import {
  flushAll,
  hasOwnText,
  hasUnsaved,
  hasUnsavedHere,
  recoverDrafts,
  saveEverywhere,
} from '../lib/session';
import { onTabClosed } from '../lib/tabs';
import { useTheme } from '../lib/theme';
import { cn } from '../lib/utils';
import Button from './Button';
import Dialog from './Dialog';
import NoteIndex, { ROW } from './NoteIndex';
import NotePage, { type PageCommands } from './NotePage';
import { preloadMarkdown } from './NoteReader';
import SamplePage from './SamplePage';
import ShortcutsDialog from './ShortcutsDialog';
import SignIn from './SignIn';
import { useToast } from './toast';

type NoteId = number | 'new';
// How a page was reached: straight from the list, so that "back" can undo that step, and the title
// a new note starts with
type PageState = { fromList?: boolean; title?: string; from?: string } | null;

const noteIn = (pathname: string): NoteId | null => {
  const id = /^\/notes\/(new|\d+)\/?$/.exec(pathname)?.[1];
  return id === undefined ? null : id === 'new' ? 'new' : Number(id);
};

const hasFinePointer = () => window.matchMedia('(pointer: fine)').matches;

/*
 * The whole app is one notebook. Closed, its cover is the sign-in page; opened, the cover is the
 * list and the note lies next to it. Every route renders this same component, so the cover really
 * opens instead of being replaced.
 */
const Book = () => {
  const { isAuthed, isNewNotebook, logout } = useAuth();
  const { pathname, state } = useLocation() as { pathname: string; state: PageState };
  const navigate = useNavigate();
  const show = useToast();
  const wide = useWide();
  const [theme, setTheme] = useTheme();
  // Not on a phone: there the sample is out of sight, and the headline would push the form around
  const demo = useVoiceCycle(!isAuthed && wide);
  const [query, setQuery] = useState('');
  const list = useNoteList(query, isAuthed);
  const { rows, searching, settled } = list;
  const [helpOpen, setHelpOpen] = useState(false);
  const [askingLeave, setAskingLeave] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const page = useRef<PageCommands>(null);

  // Signed out, every address leads to the cover; signed in, unknown ones lead to the list
  const openId = noteIn(pathname);
  useEffect(() => {
    if (!isAuthed) {
      if (pathname !== '/login') {
        void navigate('/login', { replace: true, state: { from: pathname } });
      }
    } else if (openId === null && pathname !== '/') {
      // A new notebook can't have the note someone was on their way to
      const wanted = isNewNotebook ? '/' : (state?.from ?? '/');
      void navigate(pathname === '/login' ? wanted : '/', { replace: true });
    }
  }, [isAuthed, isNewNotebook, pathname, openId, state, navigate]);

  // Next to the list lies the note that is open, or else the one the list is pointing at
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  const pointed = rows.find((n) => n.id === pointedAt) ?? rows[0];
  const previewId: NoteId | null = !wide
    ? null
    : list.count === 0 && !searching
      ? 'new'
      : (pointed?.id ?? null);
  const shownId = openId ?? previewId;
  const activeRow = rows.find((n) => n.id === shownId);

  // A new note keeps its page, caret and all, when saving gives it an id
  const [newCount, setNewCount] = useState(0);
  const [kept, setKept] = useState<{ id: number; key: string } | null>(null);
  const pageKey =
    shownId === 'new' ? `new-${newCount}` : kept?.id === shownId ? kept?.key : `note-${shownId}`;

  // What gets the focus once the next page is there
  const focusNext = useRef<'page' | 'row' | null>(null);
  const focusRow = (id: number | null) => {
    const all = document.querySelectorAll<HTMLElement>(ROW);
    const row = Array.from(all).find((el) => el.dataset.id === String(id)) ?? all[0];
    if (row) row.focus();
    else searchRef.current?.focus();
  };
  const moveFocus = useStable(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === 'page') page.current?.focus();
    if (target === 'row') focusRow(pointedAt);
  });
  // The router changes the address a moment after the state set along with it, so wait for that
  useEffect(moveFocus, [pathname, moveFocus]);

  const openNote = (id: NoteId, options?: { replace?: boolean; title?: string }) => {
    focusNext.current = 'page';
    if (id === 'new') setNewCount((n) => n + 1);
    else setPointedAt(id);
    void navigate(`/notes/${id}`, {
      replace: options?.replace,
      state: {
        fromList: openId === null || (options?.replace && state?.fromList),
        title: options?.title,
      } satisfies PageState,
    });
  };
  const newNote = (title?: string) => {
    if (openId === 'new') return;
    if (title) setQuery('');
    openNote('new', { title });
  };
  const backToList = useStable(() => {
    if (openId === null) return;
    if (typeof openId === 'number') setPointedAt(openId);
    focusNext.current = 'row';
    if (state?.fromList) void navigate(-1);
    else void navigate('/');
  });
  const search = () => {
    if (openId !== null && !wide) void navigate('/');
    // On a phone the list comes into view first
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    });
  };
  const changeQuery = (next: string) => {
    // Clearing the search leaves the note it led to in place
    setPointedAt(next.trim() ? null : typeof shownId === 'number' ? shownId : null);
    setEnterPending(false);
    setQuery(next);
    if (next.trim() && openId !== null) void navigate('/');
  };

  // Enter opens the first match, also when it's typed before the results are in
  const [enterPending, setEnterPending] = useState(false);
  const openFirst = () => {
    if (searching && !settled) setEnterPending(true);
    else if (pointed) openNote(pointed.id);
    else if (query.trim()) newNote(query.trim());
  };
  const openWaiting = useStable(openFirst);
  useEffect(() => {
    if (!enterPending || !settled) return;
    setEnterPending(false);
    openWaiting();
  }, [enterPending, settled, openWaiting]);

  const step = (by: 1 | -1) => {
    const at = rows.findIndex((n) => n.id === shownId);
    const next = rows[at === -1 ? 0 : at + by];
    if (!next) return;
    if (openId !== null) openNote(next.id, { replace: true });
    else {
      setPointedAt(next.id);
      focusRow(next.id);
    }
  };

  const onCreated = useStable((note: Note) => {
    setKept({ id: note.id, key: pageKey });
    setPointedAt(note.id);
    void navigate(`/notes/${note.id}`, {
      replace: openId !== null,
      state: { fromList: openId === null || state?.fromList } satisfies PageState,
    });
  });
  const onDeleted = useStable((id: number) => {
    const at = rows.findIndex((n) => n.id === id);
    const neighbour = rows[at + 1] ?? rows[at - 1];
    show({ title: 'Note deleted.' });
    setPointedAt(neighbour?.id ?? null);
    if (openId !== null) {
      focusNext.current = 'row';
      void navigate('/', { replace: true });
    }
  });
  // Writing in the note next to the list opens it
  const onWriting = useStable(() => {
    if (openId === null && typeof shownId === 'number') {
      setPointedAt(shownId);
      void navigate(`/notes/${shownId}`, { state: { fromList: true } satisfies PageState });
    }
  });

  const signOut = () => {
    setQuery('');
    setPointedAt(null);
    setAskingLeave(false);
    logout();
  };
  const askSignOut = async () => {
    // Without an answer from the server, what's on this device decides
    const slow = new Promise<boolean>((resolve) => setTimeout(() => resolve(hasUnsaved()), 5_000));
    if (await Promise.race([saveEverywhere(), slow])) setAskingLeave(true);
    else signOut();
  };
  const onSignedOut = useStable(() => {
    if (hasUnsaved()) {
      setAskingLeave(true);
      return;
    }
    show({ title: 'You were signed out.', description: 'Enter your password again.' });
    signOut();
  });
  useEffect(() => {
    if (isAuthed && list.signedOut) onSignedOut();
  }, [isAuthed, list.signedOut, onSignedOut]);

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
  const focusSearch = useStable(() => {
    if (pathname === '/' || pathname === '/login')
      searchRef.current?.focus({ preventScroll: true });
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

  // Opening the notebook: typing searches right away
  useEffect(() => {
    if (!isAuthed) return;
    preloadMarkdown();
    if (hasFinePointer()) focusSearch();
  }, [isAuthed, focusSearch]);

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

  useShortcuts({
    enabled: isAuthed,
    onNote: openId !== null,
    isEditing: () => page.current?.isEditing() ?? false,
    search,
    newNote: () => newNote(),
    edit: () => page.current?.edit(),
    finish: () => page.current?.finish(),
    askDelete: () => page.current?.askDelete(),
    firstRow: () => focusRow(rows[0]?.id ?? null),
    step,
    back: backToList,
    clearSearch: () => {
      if (!query) return false;
      changeQuery('');
      searchRef.current?.focus();
      return true;
    },
    help: () => setHelpOpen(true),
  });

  // On a phone the list and the note take turns
  const listHidden = isAuthed && !wide && openId !== null;
  const pageHidden = isAuthed && !wide && openId === null;
  const pane = 'max-open:absolute max-open:inset-0';

  return (
    <div
      className={cn(
        'relative flex bg-page text-ink',
        isAuthed ? 'h-dvh overflow-hidden' : 'min-h-dvh flex-col open:h-dvh open:flex-row',
      )}
    >
      <div
        inert={listHidden}
        className={cn(
          'on-cloth relative z-10 shrink-0 overflow-hidden bg-cloth text-cloth-ink open:border-l-10 open:border-cloth-spine open:transition-[width] open:duration-700 open:ease-[cubic-bezier(0.65,0,0.15,1)]',
          isAuthed ? cn('open:w-88', pane) : 'open:w-[56%] open:overflow-y-auto',
          listHidden && 'invisible',
        )}
      >
        {isAuthed ? (
          <div className="h-full animate-appear open:w-[calc(22rem-10px)]">
            <NoteIndex
              query={query}
              onQuery={changeQuery}
              searchRef={searchRef}
              notes={rows}
              count={list.count}
              searching={searching}
              settled={settled}
              failed={list.failed}
              onRetry={list.retry}
              isNewNotebook={isNewNotebook}
              activeId={typeof shownId === 'number' ? shownId : null}
              fromList={openId === null}
              onFocusRow={setPointedAt}
              onOpenFirst={openFirst}
              onNew={newNote}
              theme={theme}
              onTheme={setTheme}
              onShortcuts={() => setHelpOpen(true)}
              onLogout={() => void askSignOut()}
            />
          </div>
        ) : (
          <SignIn voice={demo.voice} onType={demo.stop} />
        )}
      </div>

      <main
        inert={pageHidden}
        className={cn(
          'min-w-0 flex-1 bg-page',
          isAuthed ? pane : 'open:overflow-y-auto',
          pageHidden && 'invisible',
        )}
      >
        {!isAuthed ? (
          <SamplePage voice={demo.voice} onPick={demo.pick} />
        ) : shownId !== null ? (
          <NotePage
            key={pageKey}
            ref={page}
            id={shownId}
            preview={openId === null && shownId !== 'new'}
            newTitle={state?.title}
            terms={searching ? activeRow?.terms : undefined}
            onBack={backToList}
            onCreated={onCreated}
            onDeleted={onDeleted}
            onWriting={onWriting}
            onSignedOut={onSignedOut}
          />
        ) : null}
      </main>

      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <Dialog
        open={askingLeave}
        onClose={() => setAskingLeave(false)}
        title="Some of your text isn't saved yet"
      >
        <p className="mt-2 text-soft">
          It hasn't reached the server and is only on this device, here or in another tab. Signing
          out removes it.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button onClick={() => setAskingLeave(false)}>Stay signed in</Button>
          <Button look="danger" onClick={signOut}>
            Sign out and lose it
          </Button>
        </div>
      </Dialog>
    </div>
  );
};

export default Book;
