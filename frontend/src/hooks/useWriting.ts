import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Note } from '../api';
import type { EditStart } from '../components/NoteEditor';
import { savedCaret } from '../lib/caret';
import { titleFor, toggleTask } from '../lib/editing';
import { blockAt, blockBelow, caretTop } from '../lib/places';
import { hasOwnText, leaveSession, openSession, type Session } from '../lib/session';

type Options = {
  id: number | 'new';
  note: Note | null;
  // Shown next to the list: nothing here may take the focus
  preview: boolean;
  newTitle?: string;
  scroller: React.RefObject<HTMLElement | null>;
  onCreated: (note: Note) => void;
  onStart: () => void;
  // Done with a new note that nothing was written in
  onNothing: () => void;
};

const NO_STATE = () => null;
const KEPT = () => true;
const NO_SUBSCRIPTION = () => () => {};
const NOTHING = { title: '', content: '' };

// Going between reading and writing a note. The saving is done by a session (lib/session.ts), which
// outlives the page if it has to; this keeps the page and the reader's place in step with it.
export const useWriting = (options: Options) => {
  const { id, note, preview, newTitle, scroller, onCreated, onStart, onNothing } = options;
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [start, setStart] = useState<EditStart>('title');
  // The text as it was when this round of editing began
  const [before, setBefore] = useState(NOTHING);
  // Goes up when the text changes from outside the editor
  const [version, setVersion] = useState(0);
  // Back to reading, though the session may still be saving
  const [finishing, setFinishing] = useState(false);
  const saveState = useSyncExternalStore(
    session?.subscribe ?? NO_SUBSCRIPTION,
    session?.state ?? NO_STATE,
  );
  const kept = useSyncExternalStore(session?.subscribe ?? NO_SUBSCRIPTION, session?.isKept ?? KEPT);
  const conflict = saveState?.kind === 'conflict' ? saveState.theirs : null;
  const editing = session !== null && (!finishing || conflict !== null || !note);

  const begin = useCallback(
    (from: EditStart) => {
      if (id !== 'new' && !note) return;
      const next = openSession(note);
      next.onCreated = onCreated;
      setBefore(note ? { title: note.title, content: note.content } : NOTHING);
      setStart(from);
      setFinishing(false);
      setSession(next);
      onStart();
    },
    [id, note, onCreated, onStart],
  );

  // A new note opens for writing, and so does one with text the server doesn't have yet
  const wantsWriting =
    session === null && !preview && (id === 'new' || (note !== null && hasOwnText(id)));
  const offered = useRef(false);
  useEffect(() => {
    if (!wantsWriting || offered.current) return;
    offered.current = true;
    if (id === 'new' && newTitle) {
      const next = openSession(null);
      if (next.isBlank()) next.edit({ title: newTitle, content: '' });
      begin({ at: 0 });
    } else begin(id === 'new' ? 'title' : { at: note?.content.length ?? 0 });
  }, [wantsWriting, begin, id, note, newTitle]);

  useEffect(() => {
    if (!session) return;
    session.onCreated = onCreated;
    return () => void leaveSession(session);
  }, [session, onCreated]);

  // Changed on another device while the editor sits here untouched: take it over
  useEffect(() => {
    if (session && note && session.adopt(note)) setVersion((v) => v + 1);
  }, [session, note]);

  // Starts writing where the reader is: at the remembered caret if it's in view, or else at the
  // first paragraph that is
  const beginHere = useCallback(() => {
    if (id === 'new' || !note) return;
    const view = scroller.current;
    const prose = view?.querySelector<HTMLElement>('.prose');
    const caret = savedCaret(id, note.content.length);
    if (!view || !prose || view.scrollHeight <= view.clientHeight + 40) {
      begin(caret ?? { at: note.content.length });
      return;
    }
    const box = view.getBoundingClientRect();
    const caretBlock = caret && blockAt(prose, caret.at)?.getBoundingClientRect();
    if (caret && caretBlock && caretBlock.top > box.top + 60 && caretBlock.top < box.bottom - 60) {
      begin({ ...caret, top: caretBlock.top });
      return;
    }
    const first = blockBelow(prose, box.top + 64);
    // From the very top the title stays in view; further down, the line being read stays put
    if (first && view.scrollTop < 8) begin({ at: first.at });
    else begin(first ?? caret ?? { at: 0 });
  }, [id, note, scroller, begin]);

  // Back to reading, with the line the caret was on where it was on the screen
  const [landAt, setLandAt] = useState<{ at: number; top: number } | null>(null);
  const finish = useCallback(() => {
    if (!session) return;
    if (session.isBlank()) {
      onNothing();
      return;
    }
    if (session.state().kind === 'conflict') return;
    const body = scroller.current?.querySelector<HTMLTextAreaElement>('textarea[aria-label=Text]');
    if (body) {
      const at = body.selectionStart;
      setLandAt({ at, top: body.getBoundingClientRect().top + caretTop(body, at) });
    }
    // Show the new text at once; the save it belongs to is on its way
    const { title, content } = session.text();
    if (note) {
      queryClient.setQueryData<Note>(['note', note.id], {
        ...note,
        title: titleFor(title, content),
        content,
      });
    }
    setFinishing(true);
    void session.flush();
  }, [session, note, scroller, onNothing, queryClient]);
  useEffect(() => {
    if (editing || !landAt) return;
    const view = scroller.current;
    const prose = view?.querySelector<HTMLElement>('.prose');
    const block = prose && blockAt(prose, landAt.at);
    if (view && block) view.scrollTop += block.getBoundingClientRect().top - landAt.top;
    view?.focus({ preventScroll: true });
    setLandAt(null);
  }, [editing, landAt, scroller]);
  useEffect(() => {
    if (finishing && saveState?.kind === 'saved' && session?.isClean()) {
      setSession(null);
      setFinishing(false);
    }
  }, [finishing, saveState, session]);

  // Ticks are saved like typing: together, in order, and kept on this device if that fails
  const tick = useCallback(
    (at: number) => {
      if (!note) return;
      const target = session ?? openSession(note);
      const { title, content } = target.text();
      const ticked = toggleTask(content, at);
      if (ticked === null) return;
      target.edit({ title, content: ticked });
      queryClient.setQueryData<Note>(['note', note.id], { ...note, content: ticked });
      if (!session) {
        setFinishing(true);
        setSession(target);
      }
    },
    [note, session, queryClient],
  );

  const revert = () => {
    session?.edit(before);
    setVersion((v) => v + 1);
  };

  const keep = (side: 'mine' | 'theirs') => {
    if (!session || !conflict) return;
    if (side === 'theirs') {
      queryClient.setQueryData<Note>(
        ['note', conflict.id],
        (old) => old && { ...old, ...conflict },
      );
    }
    session.resolve(side);
    setVersion((v) => v + 1);
    setFinishing(false);
  };

  return {
    session,
    editing,
    // Null until something was typed: "Saved" means nothing before that
    saveState: session?.isTouched() ? saveState : null,
    conflict,
    // Whether what isn't saved is at least on this device
    kept,
    start,
    version,
    begin,
    beginHere,
    finish,
    tick,
    revert,
    keep,
  };
};
