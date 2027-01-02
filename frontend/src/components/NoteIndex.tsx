import React, { useRef } from 'react';
import type { NoteListItem } from '../api';
import { useRowMotion } from '../hooks/useRowMotion';
import { groupByDate } from '../lib/dates';
import type { Theme } from '../lib/theme';
import Button from './Button';
import IndexFooter from './IndexFooter';
import NoteRow, { ROW, stepRow } from './NoteRow';
import SearchBar from './SearchBar';
import { PlusIcon } from './icons';

type Props = {
  query: string;
  onQuery: (query: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  notes: NoteListItem[];
  count: number | undefined;
  searching: boolean;
  settled: boolean;
  failed: boolean;
  onRetry: () => void;
  isNewNotebook: boolean;
  activeId: number | null;
  // The list is what's open, not a note
  fromList: boolean;
  // Behind the open note, on a phone
  hidden: boolean;
  onFocusRow: (id: number) => void;
  onOpenFirst: () => void;
  onNew: (title?: string) => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onShortcuts: () => void;
  onLogout: () => void;
};

const NoteIndex = (props: Props) => {
  const { query, notes, searching, settled, activeId, count } = props;
  const title = query.trim();
  const nothingFound = searching && settled && notes.length === 0;
  const nav = useRef<HTMLElement>(null);
  const groups = searching ? [] : groupByDate(notes);
  const order = searching
    ? notes.map((note) => note.id).join()
    : groups.map((group) => `${group.label}:${group.notes.map((note) => note.id).join()}`).join();
  useRowMotion(nav, order, { searching, hidden: props.hidden });

  // Arrow keys move between the notes; past the first one is the search
  const onListKeyDown = (e: React.KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>(ROW);
    if (!row || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!stepRow(row, e.key === 'ArrowDown' ? 1 : -1) && e.key === 'ArrowUp') {
        props.searchRef.current?.focus();
      }
    } else if (e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      row.click();
    }
  };

  const rows = (list: NoteListItem[]) => (
    <ul>
      {list.map((note) => (
        <NoteRow
          key={note.id}
          note={note}
          active={note.id === activeId}
          searching={searching}
          fromList={props.fromList}
          onFocusRow={props.onFocusRow}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex h-full flex-col">
      <SearchBar
        query={query}
        onQuery={props.onQuery}
        searchRef={props.searchRef}
        nothingFound={nothingFound}
        onOpenFirst={props.onOpenFirst}
        onNew={props.onNew}
      />

      <nav
        ref={nav}
        aria-label="Notes"
        onKeyDown={onListKeyDown}
        className="relative min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-6 open:pr-0 open:pl-2"
      >
        {props.isNewNotebook && count === 0 && (
          <div className="mx-2 mt-2 mr-3 rounded-lg bg-cloth-deep p-4 text-[0.9375rem] leading-normal">
            <p className="font-semibold">This is a new notebook</p>
            <p className="mt-1 text-cloth-soft">
              Nobody used this password before. If you expected your notes here, sign out and check
              the spelling.
            </p>
          </div>
        )}
        {props.failed ? (
          <div className="mx-2 mt-2 mr-3 rounded-lg bg-cloth-deep p-4 text-[0.9375rem]">
            <p>Couldn't load your notes.</p>
            <Button
              look="cloth"
              className="mt-1 -ml-3 underline underline-offset-4"
              onClick={props.onRetry}
            >
              Try again
            </Button>
          </div>
        ) : count === undefined && !searching ? (
          <p role="status" className="px-3.5 py-4 text-cloth-soft">
            Opening your notes…
          </p>
        ) : searching ? (
          <>
            <p role="status" className="px-3.5 pt-2 pb-1.5 text-sm text-cloth-soft">
              {settled &&
                (nothingFound
                  ? 'No note matches that'
                  : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} found`)}
              &nbsp;
            </p>
            {rows(notes)}
            {title && settled && (
              <button
                type="button"
                onClick={() => props.onNew(title)}
                className="mt-1 flex w-[calc(100%-0.5rem)] items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-cloth-soft hover:bg-white/8 hover:text-cloth-ink"
              >
                <PlusIcon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">New note called “{title}”</span>
                <kbd className="shrink-0 font-sans text-sm max-open:hidden">
                  {nothingFound ? 'Enter' : 'Shift Enter'}
                </kbd>
              </button>
            )}
          </>
        ) : count === 0 ? (
          <div className="px-3.5 py-4 text-cloth-soft">
            <p>Your notes will be listed here.</p>
            <Button
              className="mt-3 bg-page hover:bg-sunk open:hidden"
              onClick={() => props.onNew()}
            >
              Write the first note
            </Button>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 data-motion={group.label} className="px-3.5 pt-4 pb-1 text-sm text-cloth-soft">
                {group.label}
              </h2>
              {rows(group.notes)}
            </section>
          ))
        )}
      </nav>

      <IndexFooter
        count={count}
        theme={props.theme}
        onTheme={props.onTheme}
        onShortcuts={props.onShortcuts}
        onLogout={props.onLogout}
      />
    </div>
  );
};

export default NoteIndex;
