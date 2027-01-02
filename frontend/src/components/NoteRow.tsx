import React, { memo } from 'react';
import { Link } from 'react-router';
import type { NoteListItem } from '../api';
import { rowTime } from '../lib/dates';
import { cn } from '../lib/utils';
import Marked from './Marked';

export const ROW = 'a[data-note-link]';

// Moves the focus from a row to the one before or after it, or to the first; false if there is none
export const stepRow = (from: HTMLElement | null, step: 1 | -1): boolean => {
  const rows = Array.from(document.querySelectorAll<HTMLElement>(ROW));
  const next = from ? rows[rows.indexOf(from) + step] : rows[0];
  next?.focus();
  return !!next;
};

type RowProps = {
  note: NoteListItem;
  active: boolean;
  searching: boolean;
  fromList: boolean;
  onFocusRow: (id: number) => void;
};

const NoteRow = memo(({ note, active, searching, fromList, onFocusRow }: RowProps) => (
  <li data-motion={note.id}>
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
NoteRow.displayName = 'NoteRow';

export default NoteRow;
