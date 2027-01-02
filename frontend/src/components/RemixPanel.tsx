import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchPersonas } from '../api';
import { VOICES, voiceFor, type Voice } from '../config/voices';
import Button from './Button';
import { CloseIcon } from './icons';

const DEFAULT_PERSONAS = VOICES.slice(1).map((v) => v.id);

type Props = {
  onPick: (voice: Voice) => void;
  onClose: () => void;
};

// The voices a note can be rewritten in, each showing what it does to the same sentence
const RemixPanel = ({ onPick, onClose }: Props) => {
  const { data: personas = DEFAULT_PERSONAS } = useQuery({
    queryKey: ['personas'],
    queryFn: fetchPersonas,
    staleTime: 60 * 60 * 1000,
  });
  return (
    <div className="unfold">
      <section
        aria-label="Remix"
        className="mb-8 rounded-xl bg-sunk p-4 open:p-5"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          onClose();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-bold">Remix this note as</h2>
            <p className="text-[0.9375rem] leading-snug text-soft">
              AI rewrites the text in another voice. You can always put the original back.
            </p>
          </div>
          <Button square aria-label="Close" onClick={onClose} className="-mt-1.5 -mr-1.5">
            <CloseIcon />
          </Button>
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {personas.map(voiceFor).map((voice, i) => (
            <li key={voice.id}>
              <button
                type="button"
                autoFocus={i === 0}
                onClick={() => onPick(voice)}
                className="block w-full rounded-md px-2.5 py-2 text-left leading-snug hover:bg-page"
              >
                <span className="font-semibold" style={{ color: voice.ink }}>
                  {voice.label}
                </span>
                <span className="block truncate text-[0.9375rem] text-soft">
                  {voice.sample.split('\n')[0].replace(/^- /, '')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default RemixPanel;
