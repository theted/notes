import React from 'react';
import type { Voice } from '../config/voices';
import type { Remixed } from '../hooks/useNoteActions';

type Props = {
  busyWith: Voice | null;
  remixed: Remixed | null;
  isSwapping: boolean;
  onSwap: () => void;
};

// Above the text: which voice is at work on it, or was, and the way back to the original
const RemixNotice = ({ busyWith, remixed, isSwapping, onSwap }: Props) => {
  if (busyWith) {
    return (
      <p role="status" className="mb-4 font-semibold" style={{ color: busyWith.ink }}>
        Remixing as {busyWith.label}…
      </p>
    );
  }
  if (!remixed) return null;
  const { voice, restored } = remixed;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.9375rem]">
      <span role="status" className="font-semibold" style={{ color: voice.ink }}>
        {restored ? 'This is the original again.' : `Remixed as ${voice.label}.`}
      </span>
      <button
        type="button"
        disabled={isSwapping}
        onClick={onSwap}
        className="rounded text-petrol underline underline-offset-4 hover:decoration-2"
      >
        {restored ? `Show the ${voice.label} one` : 'Put the original back'}
      </button>
    </div>
  );
};

export default RemixNotice;
