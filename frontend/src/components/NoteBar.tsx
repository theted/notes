import React from 'react';
import type { SaveState } from '../lib/autosave';
import { MOD } from '../config/shortcuts';
import { cn } from '../lib/utils';
import Button from './Button';
import Menu, { type MenuItem } from './Menu';
import SaveStatus from './SaveStatus';
import { BackIcon } from './icons';

type Props = {
  editing: boolean;
  saveState: SaveState | null;
  // Whether text that isn't saved is at least on this device
  kept: boolean;
  // What the status line says while there's nothing to report
  idle: string;
  // The note's name, once its heading is out of sight
  title?: string;
  text: string;
  menu: MenuItem[];
  isRemixing: boolean;
  remixOpen: boolean;
  onRemix: () => void;
  onEdit: () => void;
  onDone: () => void;
  onBack: () => void;
};

const countWords = (text: string): number =>
  text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;

const lengthOf = (text: string): string => {
  const words = countWords(text);
  const count = `${words.toLocaleString('en')} ${words === 1 ? 'word' : 'words'}`;
  return words >= 400 ? `${count}, ${Math.round(words / 220)} min to read` : count;
};

// The bar above a note
const NoteBar = (props: Props) => (
  <div
    className={cn(
      'sticky top-0 z-20 -mx-5 flex h-14 items-center gap-1 border-b px-2 transition-[border-color] open:-mx-14 open:px-14',
      props.title === undefined ? 'border-transparent' : 'border-line',
      // While the page is tinted for a remix, the bar lets that through
      !props.isRemixing && 'bg-page/92 backdrop-blur-sm',
    )}
  >
    <Button square className="open:hidden" aria-label="Back to the notes" onClick={props.onBack}>
      <BackIcon />
    </Button>
    <div className="mx-auto flex w-full max-w-[41rem] min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">
        {props.title !== undefined && !props.saveState ? (
          // Only for the eye: the heading is on the page for everyone else
          <p aria-hidden className="animate-rise truncate font-semibold">
            {props.title}
          </p>
        ) : (
          <SaveStatus state={props.saveState} kept={props.kept} idle={props.idle} />
        )}
      </div>
      {props.editing ? (
        <Button look="solid" onClick={props.onDone} title={`${MOD} Space`}>
          Done
        </Button>
      ) : (
        <>
          <Button
            aria-expanded={props.remixOpen}
            disabled={!props.text.trim() || props.isRemixing}
            onClick={props.onRemix}
          >
            Remix
          </Button>
          <Button onClick={props.onEdit} title={`${MOD} Space`}>
            Edit
          </Button>
        </>
      )}
      <Menu label="More" items={props.menu} footer={lengthOf(props.text)} />
    </div>
  </div>
);

export default NoteBar;
