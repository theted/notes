import React, { lazy, Suspense, useCallback, useState } from 'react';
import type { Note } from '../api';
import { offsetFromPoint } from '../lib/places';
import type { EditStart } from './NoteEditor';
import Marked from './Marked';
import Outline from './Outline';
import ReadableFallback from './ReadableFallback';

const loadMarkdown = () => import('./Markdown');
const Markdown = lazy(loadMarkdown);
// Fetched as soon as the notebook opens, so that the first note doesn't wait for it
export const preloadMarkdown = () => void loadMarkdown().catch(() => {});

const OUTLINE_MIN_HEADINGS = 3;
const OUTLINE_MIN_CHARS = 900;

type Props = {
  note: Note;
  terms?: readonly string[];
  scroller: React.RefObject<HTMLElement | null>;
  onEdit: (start: EditStart) => void;
  onToggleTask: (at: number) => void;
};

const NoteReader = ({ note, terms, scroller, onEdit, onToggleTask }: Props) => {
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const onHeadings = useCallback((next: HTMLElement[]) => setHeadings(next), []);
  const isLong =
    note.content.length >= OUTLINE_MIN_CHARS && headings.length >= OUTLINE_MIN_HEADINGS;

  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('a, button, input, summary')) return;
    const at = offsetFromPoint(note.content, e.clientX, e.clientY);
    if (at !== null) onEdit({ at, top: e.clientY - 14 });
  };

  return (
    <>
      <h1
        onDoubleClick={() => onEdit('title')}
        className="text-[1.75rem] leading-[1.2] font-bold tracking-[-0.018em] [overflow-wrap:anywhere] open:text-[2.125rem]"
      >
        <Marked text={note.title} terms={terms} />
      </h1>
      {isLong && <Outline headings={headings} scroller={scroller} />}
      <div className="mt-6" onDoubleClick={onDoubleClick}>
        {note.content.trim() ? (
          <ReadableFallback text={note.content}>
            <Suspense fallback={null}>
              <Markdown
                content={note.content}
                terms={terms}
                onToggleTask={onToggleTask}
                onHeadings={onHeadings}
              />
            </Suspense>
          </ReadableFallback>
        ) : (
          <button
            type="button"
            onClick={() => onEdit({ at: 0 })}
            className="rounded-md text-soft hover:text-ink"
          >
            Only a title so far. Write something
          </button>
        )}
      </div>
    </>
  );
};

export default NoteReader;
