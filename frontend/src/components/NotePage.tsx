import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError, fetchNote, reasonFor, type Note } from '../api';
import { useNoteActions } from '../hooks/useNoteActions';
import { useStable } from '../hooks/useStable';
import { useWriting } from '../hooks/useWriting';
import { editedAt } from '../lib/dates';
import { cn } from '../lib/utils';
import Button from './Button';
import ConflictNotice from './ConflictNotice';
import Dialog from './Dialog';
import type { MenuItem } from './Menu';
import NoteBar from './NoteBar';
import NoteEditor from './NoteEditor';
import NoteReader from './NoteReader';
import RemixNotice from './RemixNotice';
import RemixPanel from './RemixPanel';
import { BackIcon } from './icons';
import { useToast } from './toast';

// What the shortcuts in Book.tsx can ask of the open note
export type PageCommands = {
  isEditing: () => boolean;
  edit: () => void;
  finish: () => void;
  askDelete: () => void;
  focus: () => void;
};

type Props = {
  id: number | 'new';
  // Shown next to the list while the list is in use, so nothing here may take the focus
  preview: boolean;
  // What a new note starts out being called
  newTitle?: string;
  terms?: readonly string[];
  ref?: React.Ref<PageCommands>;
  onBack: () => void;
  onCreated: (note: Note) => void;
  onDeleted: (id: number) => void;
  onWriting: () => void;
  onSignedOut: () => void;
};

// Where each note was scrolled to, for as long as the tab is open
const scrollMemory = new Map<number, number>();

const NotePage = ({ id, preview, newTitle, terms, ref, onBack, ...on }: Props) => {
  const show = useToast();
  const scroller = useRef<HTMLDivElement>(null);
  const [remixOpen, setRemixOpen] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);

  const query = useQuery({
    queryKey: ['note', id],
    queryFn: () => fetchNote(id as number),
    enabled: id !== 'new',
    retry: (count, e) => !(e instanceof ApiError) && count < 2,
  });
  const note = query.data ?? null;

  const writing = useWriting({
    id,
    note,
    preview,
    newTitle,
    scroller,
    onCreated: on.onCreated,
    onStart: useStable(() => {
      setRemixOpen(false);
      on.onWriting();
    }),
    onNothing: onBack,
  });
  const { session, editing } = writing;

  const actions = useNoteActions(id, {
    flush: () => session?.flush(),
    onRemixed: () => scroller.current?.scrollTo({ top: 0 }),
    onDeleted: on.onDeleted,
    onSignedOut: on.onSignedOut,
  });
  const { busyWith, remixed } = actions;

  // Coming back to a note continues where it was left, unless a search is showing its match
  const hasNote = note !== null;
  const goToPlace = useStable((view: HTMLElement, noteId: number) => {
    if (!terms?.length) view.scrollTop = scrollMemory.get(noteId) ?? 0;
  });
  useEffect(() => {
    const view = scroller.current;
    if (!view || !hasNote || typeof id !== 'number') return;
    goToPlace(view, id);
    const remember = () => scrollMemory.set(id, view.scrollTop);
    view.addEventListener('scroll', remember, { passive: true });
    return () => view.removeEventListener('scroll', remember);
  }, [id, hasNote, goToPlace]);

  const title = note?.title;
  useEffect(() => {
    document.title = title && !preview ? `${title} – Notes` : 'Notes';
    return () => {
      document.title = 'Notes';
    };
  }, [title, preview]);

  const askDelete = () => setAskingDelete(true);
  const focus = () => {
    const view = scroller.current;
    if (view && !view.contains(document.activeElement)) view.focus({ preventScroll: true });
  };
  useImperativeHandle(ref, () => ({
    isEditing: () => editing,
    edit: writing.beginHere,
    finish: writing.finish,
    askDelete: () => typeof id === 'number' && askDelete(),
    focus,
  }));

  if (id !== 'new' && !note) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div ref={scroller} tabIndex={-1} className="h-full p-5 outline-none open:p-14">
        <Button className="mb-6 -ml-2 open:hidden" onClick={onBack}>
          <BackIcon /> Notes
        </Button>
        {query.isError ? (
          <div className="sheet mx-auto max-w-[41rem]">
            <h1 className="text-xl font-bold">
              {missing ? "This note isn't here" : "Couldn't open this note"}
            </h1>
            <p className="mt-2 text-soft">
              {missing
                ? 'It may have been deleted, or it belongs to another notebook.'
                : reasonFor(query.error)}
            </p>
            {!missing && (
              <Button look="solid" className="mt-4" onClick={() => void query.refetch()}>
                Try again
              </Button>
            )}
          </div>
        ) : (
          <p role="status" className="sr-only">
            Opening the note
          </p>
        )}
      </div>
    );
  }

  const text = session?.text().content ?? note?.content ?? '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      show({ title: 'Copied as Markdown.' });
    } catch {
      show({ title: "Couldn't copy.", description: 'The browser blocked the clipboard.' });
    }
  };
  const revert = () => {
    writing.revert();
    show({ title: 'Back to how the note was when you started editing.' });
  };
  const menu: MenuItem[] = [{ label: 'Copy as Markdown', onSelect: () => void copy() }];
  if (editing && note) menu.push({ label: 'Undo everything since I started', onSelect: revert });
  if (!editing && note?.originalContent != null) {
    menu.push({ label: 'Swap with the version before', onSelect: actions.swap });
  }
  if (id !== 'new') menu.push({ label: 'Delete note', onSelect: askDelete, danger: true });

  return (
    <div
      ref={scroller}
      tabIndex={-1}
      className="sheet relative h-full overflow-y-auto overscroll-contain px-5 transition-colors duration-700 outline-none open:px-14"
      style={{
        backgroundColor: busyWith
          ? `color-mix(in oklab, ${busyWith.ink} 9%, var(--page))`
          : undefined,
      }}
    >
      <NoteBar
        editing={editing}
        saveState={writing.saveState}
        kept={writing.kept}
        idle={note && !editing ? editedAt(note.updatedAt) : 'Saves as you type'}
        text={text}
        menu={menu}
        isRemixing={busyWith !== null}
        remixOpen={remixOpen}
        onRemix={() => setRemixOpen(!remixOpen)}
        onEdit={writing.beginHere}
        onDone={writing.finish}
        onBack={onBack}
      />

      <article className="relative mx-auto max-w-[41rem] pt-4 pb-24 open:pt-8">
        {writing.conflict && (
          <ConflictNotice theirs={writing.conflict} kept={writing.kept} onKeep={writing.keep} />
        )}
        {remixOpen && !editing && (
          <RemixPanel
            onPick={(voice) => {
              setRemixOpen(false);
              focus();
              actions.remix(voice);
            }}
            onClose={() => setRemixOpen(false)}
          />
        )}
        {!editing && (
          <RemixNotice
            busyWith={busyWith}
            remixed={remixed}
            isSwapping={actions.isSwapping}
            onSwap={actions.swap}
          />
        )}
        {editing && session ? (
          <NoteEditor
            session={session}
            noteId={typeof id === 'number' ? id : null}
            start={writing.start}
            scroller={scroller}
            version={writing.version}
          />
        ) : note ? (
          <div
            // A remix or a swap comes into focus as a new text; an edit is simply there
            key={remixed?.turn}
            className={cn(
              'transition-[opacity,filter] duration-500',
              busyWith && 'opacity-45 blur-[2px]',
              remixed && 'animate-settle',
            )}
          >
            <NoteReader
              note={note}
              terms={terms}
              scroller={scroller}
              onEdit={writing.begin}
              onToggleTask={writing.tick}
            />
          </div>
        ) : null}
      </article>

      <Dialog
        open={askingDelete}
        onClose={() => setAskingDelete(false)}
        title={`Delete “${note?.title ?? 'this note'}”?`}
      >
        <p className="mt-2 text-soft">It will be gone for good.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button onClick={() => setAskingDelete(false)}>Keep it</Button>
          <Button
            look="danger"
            disabled={actions.isRemoving}
            onClick={() => actions.remove(undefined, { onSettled: () => setAskingDelete(false) })}
          >
            Delete note
          </Button>
        </div>
      </Dialog>
    </div>
  );
};

export default NotePage;
