import React, { useEffect, useState } from 'react';
import type { SaveState } from '../lib/autosave';

type Props = { state: SaveState | null; kept: boolean; idle: string };

// One quiet line saying where the text is. Only trouble gets announced to screen readers; "Saved"
// after every pause would drown out the writing.
const SaveStatus = ({ state, kept, idle }: Props) => {
  // Fast saves would flicker, so "Saving" shows only when one takes a while
  const [slow, setSlow] = useState(false);
  const saving = state?.kind === 'saving';
  useEffect(() => {
    if (!saving) return;
    const timer = window.setTimeout(() => setSlow(true), 600);
    return () => {
      window.clearTimeout(timer);
      setSlow(false);
    };
  }, [saving]);

  const trouble =
    state?.kind === 'retrying'
      ? kept
        ? 'Not saved yet. Your text is kept on this device'
        : 'Not saved yet. Leave this tab open'
      : state?.kind === 'refused'
        ? `Not saved. ${state.message}`
        : state?.kind === 'conflict'
          ? 'Not saved. This note has two versions'
          : null;
  const calm = !state ? idle : state.kind === 'saved' ? 'Saved' : slow ? 'Saving…' : 'Writing…';

  return (
    <p className="min-w-0 truncate text-[0.9375rem]">
      <span role="status" className="text-danger">
        {trouble}
      </span>
      {!trouble && <span className="text-soft">{calm}</span>}
    </p>
  );
};

export default SaveStatus;
