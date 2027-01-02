import React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError, reasonFor, type Note } from '../api';
import Button from './Button';
import { BackIcon } from './icons';

type Props = {
  ref: React.Ref<HTMLDivElement>;
  // The request for the note: still under way, or failed
  query: UseQueryResult<Note>;
  onBack: () => void;
};

// The page before its note is there, and when it can't be had
const NoteUnavailable = ({ ref, query, onBack }: Props) => {
  const missing = query.error instanceof ApiError && query.error.status === 404;
  return (
    <div ref={ref} tabIndex={-1} className="h-full p-5 outline-none open:p-14">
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
};

export default NoteUnavailable;
