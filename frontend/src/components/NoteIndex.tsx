import React, { memo } from 'react';
import { Link } from 'react-router';
import type { NoteListItem } from '../api';
import { MOD } from '../config/shortcuts';
import { groupByDate, rowTime } from '../lib/dates';
import type { Theme } from '../lib/theme';
import { cn } from '../lib/utils';
import Button from './Button';
import Marked from './Marked';
import {
  CloseIcon,
  KeysIcon,
  LeaveIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
  SystemIcon,
} from './icons';

export const ROW = 'a[data-note-link]';

type RowProps = {
  note: NoteListItem;
  active: boolean;
  searching: boolean;
  fromList: boolean;
  onFocusRow: (id: number) => void;
};

const Row = memo(({ note, active, searching, fromList, onFocusRow }: RowProps) => (
  <li>
    <Link
      to={`/notes/${note.id}`}
      state={{ fromList }}
      data-note-link
      data-id={note.id}
      aria-current={active ? 'page' : undefined}
      onFocus={() => onFocusRow(note.id)}
      // The open note is a tab: the page's own colour, reaching over to it
      className={cn(
        'block rounded-lg px-3.5 py-2.5 -outline-offset-2 open:rounded-r-none',
        active
          ? 'open:bg-page open:text-ink open:focus-visible:outline-petrol!'
          : 'hover:bg-white/8',
      )}
    >
      <span className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate font-semibold">
          <Marked text={note.title} terms={note.terms} />
        </span>
        <time
          dateTime={note.updatedAt}
          className={cn(
            'shrink-0 text-[0.8125rem] tabular-nums',
            active ? 'text-cloth-soft open:text-soft' : 'text-cloth-soft',
          )}
        >
          {rowTime(note.updatedAt)}
        </time>
      </span>
      <span
        className={cn(
          'mt-0.5 text-[0.9375rem] leading-snug',
          searching ? 'line-clamp-2' : 'block truncate',
          active ? 'text-cloth-soft open:text-soft' : 'text-cloth-soft',
        )}
      >
        {searching && note.snippet ? (
          <Marked text={note.snippet} terms={note.terms} />
        ) : (
          note.preview || 'No text yet'
        )}
      </span>
    </Link>
  </li>
));
Row.displayName = 'Row';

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
  onFocusRow: (id: number) => void;
  onOpenFirst: () => void;
  onNew: (title?: string) => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onShortcuts: () => void;
  onLogout: () => void;
};

const THEMES: Record<Theme, { icon: typeof SunIcon; name: string; next: Theme }> = {
  system: { icon: SystemIcon, name: 'like the system', next: 'light' },
  light: { icon: SunIcon, name: 'light', next: 'dark' },
  dark: { icon: MoonIcon, name: 'dark', next: 'system' },
};

const focusRow = (from: HTMLElement | null, step: 1 | -1): boolean => {
  const rows = Array.from(document.querySelectorAll<HTMLElement>(ROW));
  const next = from ? rows[rows.indexOf(from) + step] : rows[0];
  next?.focus();
  return !!next;
};

const NoteIndex = (props: Props) => {
  const { query, notes, searching, settled, activeId, count } = props;
  const title = query.trim();
  const theme = THEMES[props.theme];
  const ThemeIcon = theme.icon;
  const nothingFound = searching && settled && notes.length === 0;

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusRow(null, 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (title && (e.shiftKey || nothingFound)) props.onNew(title);
      else props.onOpenFirst();
    } else if (
      e.key === 'ArrowRight' &&
      selectionStart === value.length &&
      selectionEnd === value.length &&
      !e.shiftKey
    ) {
      e.preventDefault();
      props.onOpenFirst();
    }
  };

  // Arrow keys move between the notes; past the first one is the search
  const onListKeyDown = (e: React.KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>(ROW);
    if (!row || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!focusRow(row, e.key === 'ArrowDown' ? 1 : -1) && e.key === 'ArrowUp') {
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
        <Row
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
      <header className="flex gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] open:pt-4 open:pl-4">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-3 left-3 size-5 text-cloth-soft" />
          <input
            ref={props.searchRef}
            id="notes-search"
            type="search"
            value={query}
            onChange={(e) => props.onQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Search notes"
            placeholder="Search or start a note"
            className={cn(
              'h-11 w-full appearance-none rounded-lg bg-cloth-deep pl-10 text-base text-cloth-ink [&::-webkit-search-cancel-button]:hidden',
              query ? 'pr-10' : 'pr-2',
            )}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                props.onQuery('');
                props.searchRef.current?.focus();
              }}
              className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-md text-cloth-soft hover:text-cloth-ink"
            >
              <CloseIcon className="size-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="New note"
          title={`New note, ${MOD} Space`}
          onClick={() => props.onNew()}
          className="grid size-11 shrink-0 place-items-center rounded-lg bg-page text-ink hover:bg-sunk"
        >
          <PlusIcon />
        </button>
      </header>

      <nav
        aria-label="Notes"
        onKeyDown={onListKeyDown}
        className="min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-2 pb-6 open:pr-0 open:pl-2"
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
          groupByDate(notes).map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 className="px-3.5 pt-4 pb-1 text-sm text-cloth-soft">{group.label}</h2>
              {rows(group.notes)}
            </section>
          ))
        )}
      </nav>

      <footer className="flex items-center gap-1 border-t border-cloth-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-cloth-soft">
        <p className="flex-1 pl-1.5 text-sm">
          {count !== undefined && `${count.toLocaleString('en')} ${count === 1 ? 'note' : 'notes'}`}
        </p>
        <Button
          look="cloth"
          square
          className="max-open:hidden"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
          onClick={props.onShortcuts}
        >
          <KeysIcon />
        </Button>
        <Button
          look="cloth"
          square
          aria-label={`Colours: ${theme.name}. Change`}
          title={`Colours: ${theme.name}`}
          onClick={() => props.onTheme(theme.next)}
        >
          <ThemeIcon />
        </Button>
        <Button look="cloth" square aria-label="Sign out" title="Sign out" onClick={props.onLogout}>
          <LeaveIcon />
        </Button>
      </footer>
    </div>
  );
};

export default NoteIndex;
