import React from 'react';
import type { Saved } from '../lib/autosave';
import Button from './Button';

type Props = { theirs: Saved; kept: boolean; onKeep: (side: 'mine' | 'theirs') => void };

const ConflictNotice = ({ theirs, kept, onKeep }: Props) => (
  <section
    aria-label="Two versions"
    className="mb-8 rounded-xl border-2 border-danger p-4 text-[0.9375rem] leading-normal open:p-5"
  >
    <h2 className="font-bold">This note was changed somewhere else while you were writing</h2>
    <p className="mt-1">
      {kept
        ? 'Your text is below and is kept on this device.'
        : 'Your text is below, and only there: leave this tab open until you have chosen.'}{' '}
      Which version should stay?
    </p>
    <details className="mt-2">
      <summary className="w-fit rounded text-petrol">Show the other version</summary>
      <div className="mt-2 max-h-60 overflow-y-auto rounded-lg bg-sunk p-3 [overflow-wrap:anywhere] whitespace-pre-wrap">
        <p className="font-semibold">{theirs.title}</p>
        {theirs.content}
      </div>
    </details>
    <div className="mt-4 flex flex-wrap gap-2">
      <Button look="solid" onClick={() => onKeep('mine')}>
        Keep my version
      </Button>
      <Button onClick={() => onKeep('theirs')}>Use the other version</Button>
    </div>
  </section>
);

export default ConflictNotice;
