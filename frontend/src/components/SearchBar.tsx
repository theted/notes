import React from 'react';
import { MOD } from '../config/shortcuts';
import { cn } from '../lib/utils';
import { stepRow } from './NoteRow';
import { CloseIcon, PlusIcon, SearchIcon } from './icons';

type Props = {
  query: string;
  onQuery: (query: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  // The results for what's typed are in, and there are none
  nothingFound: boolean;
  onOpenFirst: () => void;
  onNew: (title?: string) => void;
};

// The search field, which also starts notes, and the button for a new one
const SearchBar = ({ query, onQuery, searchRef, nothingFound, onOpenFirst, onNew }: Props) => {
  const title = query.trim();

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepRow(null, 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (title && (e.shiftKey || nothingFound)) onNew(title);
      else onOpenFirst();
    } else if (
      e.key === 'ArrowRight' &&
      selectionStart === value.length &&
      selectionEnd === value.length &&
      !e.shiftKey
    ) {
      e.preventDefault();
      onOpenFirst();
    }
  };

  return (
    <header className="flex gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] open:pt-4 open:pl-4">
      <div className="relative min-w-0 flex-1">
        <SearchIcon className="pointer-events-none absolute top-3 left-3 size-5 text-cloth-soft" />
        <input
          ref={searchRef}
          id="notes-search"
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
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
              onQuery('');
              searchRef.current?.focus();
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
        onClick={() => onNew()}
        className="grid size-11 shrink-0 place-items-center rounded-lg bg-page text-ink hover:bg-sunk"
      >
        <PlusIcon />
      </button>
    </header>
  );
};

export default SearchBar;
