import React from 'react';
import { VOICES, type Voice } from '../config/voices';
import { cn } from '../lib/utils';

type Props = { voice: Voice; onPick: (voice: Voice) => void };

// The page sticking out from under the cover: a real note, as each voice really rewrote it
const SamplePage = ({ voice, onPick }: Props) => (
  <section
    aria-label="A sample note"
    className="sheet flex min-h-full flex-col justify-center px-6 py-14 open:px-[clamp(2rem,5vw,5rem)]"
  >
    <div className="max-w-[31rem]">
      <h2 className="text-[1.75rem] leading-[1.2] font-bold tracking-[-0.018em] open:text-[2.125rem]">
        Plant care
      </h2>
      <div
        key={voice.id}
        className="mt-6 min-h-[13.5rem] animate-settle space-y-[1lh] sm:min-h-[12rem] open:min-h-[16rem]"
        style={{ color: voice.ink }}
      >
        {voice.sample.includes('\n- ') ? (
          <ul className="list-disc space-y-1 pl-5">
            {voice.sample.split('\n').map((line) => (
              <li key={line}>{line.replace(/^- /, '')}</li>
            ))}
          </ul>
        ) : (
          voice.sample.split('\n\n').map((line) => <p key={line}>{line}</p>)
        )}
      </div>
      <h3 className="mt-8 text-[0.9375rem] font-semibold">Remix it as</h3>
      <ul className="mt-1.5 -ml-2.5 flex flex-wrap gap-y-0.5">
        {VOICES.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              aria-pressed={v.id === voice.id}
              onClick={() => onPick(v)}
              className={cn(
                'rounded-md px-2.5 py-1 text-[0.9375rem] hover:bg-sunk',
                v.id === voice.id
                  ? 'font-semibold underline decoration-2 underline-offset-[0.35em]'
                  : 'text-soft',
              )}
              style={v.id === voice.id ? { color: v.ink } : undefined}
            >
              {v.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

export default SamplePage;
