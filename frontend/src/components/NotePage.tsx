import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError, fetchNote, type Note } from '../api';
import { useNoteActions } from '../hooks/useNoteActions';
import { useStable } from '../hooks/useStable';
import { useWriting } from '../hooks/useWriting';
import { editedAt } from '../lib/dates';
import { hasActed, keepWhileLeaving } from '../lib/motion';
import { cn } from '../lib/utils';
import ConflictNotice from './ConflictNotice';
import DeleteDialog from './DeleteDialog';
import type { MenuItem } from './Menu';
import NoteBar from './NoteBar';
import NoteEditor from './NoteEditor';
import NoteReader from './NoteReader';
import NoteUnavailable from './NoteUnavailable';
import RemixNotice from './RemixNotice';
import RemixPanel from './RemixPanel';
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
  // The title has scrolled up behind the bar, which then shows it instead
  const [pastTitle, setPastTitle] = useState(false);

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
  // Set while rendering, so that the text coming back is already known to be a switch
  const [hasEdited, setHasEdited] = useState(false);
  if (editing && !hasEdited) setHasEdited(true);
  const [arrives] = useState(hasActed);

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
  // An opened note takes the focus. Before it had loaded there was only a placeholder to give it to,
  // and that one is gone now.
  useEffect(() => {
    const active = document.activeElement;
    // On a phone the tapped row still has it, though the list is out of reach by now
    if (hasNote && !preview && (active === document.body || active?.closest('[inert]'))) {
      scroller.current?.focus({ preventScroll: true });
    }
  }, [hasNote, preview]);
  useEffect(() => {
    const view = scroller.current;
    if (!view || !hasNote || typeof id !== 'number') return;
    goToPlace(view, id);
    const remember = () => {
      scrollMemory.set(id, view.scrollTop);
      setPastTitle(view.scrollTop > 88);
    };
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

  // On the way back to the list on a phone, what was on the page leaves with it
  useLayoutEffect(
    () => () => {
      if (scroller.current) keepWhileLeaving(scroller.current);
    },
    [],
  );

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
    return <NoteUnavailable ref={scroller} query={query} onBack={onBack} />;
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
        title={pastTitle && !editing ? note?.title : undefined}
        text={text}
        menu={menu}
        isRemixing={busyWith !== null}
        remixOpen={remixOpen}
        onRemix={() => setRemixOpen(!remixOpen)}
        onEdit={writing.beginHere}
        onDone={writing.finish}
        onBack={onBack}
      />

      {/* On a phone the whole page slides in instead */}
      <article
        className={cn(
          'relative mx-auto max-w-[41rem] pt-4 pb-24 open:pt-8',
          arrives && 'open:animate-rise',
        )}
      >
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
          <div className={cn(hasActed() && 'animate-swap')}>
            <NoteEditor
              session={session}
              noteId={typeof id === 'number' ? id : null}
              start={writing.start}
              scroller={scroller}
              version={writing.version}
            />
          </div>
        ) : note ? (
          <div
            // A remix or a swap comes into focus as a new text; an edit is simply there
            key={remixed?.turn}
            className={cn(
              'transition-[opacity,filter] duration-500',
              busyWith && 'opacity-45 blur-[2px]',
              remixed ? 'animate-settle' : hasEdited && 'animate-swap',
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

      <DeleteDialog
        open={askingDelete}
        title={note?.title ?? 'this note'}
        busy={actions.isRemoving}
        onClose={() => setAskingDelete(false)}
        onDelete={() => actions.remove(undefined, { onSettled: () => setAskingDelete(false) })}
      />
    </div>
  );
};

export default NotePage;
