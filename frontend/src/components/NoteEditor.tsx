import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyEdit } from '../lib/apply';
import type { Autosave, Text } from '../lib/autosave';
import { saveCaret } from '../lib/caret';
import { continueList, fence, toggleLines, toggleWrap, type Edit } from '../lib/editing';
import { caretTop } from '../lib/places';
import Button from './Button';
import { BoldIcon, CodeIcon, HeadingIcon, ListIcon, TaskIcon } from './icons';

// Where to start: the caret's place in the text, and how high on the screen to put that line
export type EditStart = { at: number; end?: number; top?: number } | 'title';

type Props = {
  session: Autosave;
  // For the caret memory; a note that doesn't exist yet has none
  noteId: number | null;
  start: EditStart;
  scroller: React.RefObject<HTMLElement | null>;
  // Changes when the text was replaced from outside: undone, or taken from another device
  version: number;
};

const FORMATS = [
  { label: 'Heading', icon: HeadingIcon, edit: (t, s) => toggleLines(t, s, '## ') },
  { label: 'List', icon: ListIcon, edit: (t, s) => toggleLines(t, s, '- ') },
  { label: 'Task', icon: TaskIcon, edit: (t, s) => toggleLines(t, s, '- [ ] ') },
  { label: 'Bold', icon: BoldIcon, edit: (t, s) => toggleWrap(t, s, '**') },
  { label: 'Code block', icon: CodeIcon, edit: fence },
] satisfies {
  label: string;
  icon: React.ComponentType;
  edit: (text: string, selection: { start: number; end: number }) => Edit;
}[];

const growsByItself = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

// Fits a textarea to its text where the browser can't do that itself
const useGrow = (ref: React.RefObject<HTMLTextAreaElement | null>, value: string) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || growsByItself) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, value]);
};

const NoteEditor = ({ session, noteId, start, scroller, version }: Props) => {
  const [text, setText] = useState<Text>(() => session.text());
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useGrow(titleRef, text.title);
  useGrow(bodyRef, text.content);

  const change = (next: Partial<Text>) => {
    const merged = { ...session.text(), ...next };
    setText(merged);
    session.edit(merged);
  };

  useEffect(() => setText(session.text()), [session, version]);

  // Start writing where the reader was, with that line staying where it is on the screen
  const [first] = useState(start);
  useLayoutEffect(() => {
    if (first === 'title') {
      titleRef.current?.focus({ preventScroll: true });
      return;
    }
    const el = bodyRef.current;
    const view = scroller.current;
    if (!el || !view) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(first.at, first.end ?? first.at);
    const line = el.getBoundingClientRect().top + caretTop(el, first.at);
    const box = view.getBoundingClientRect();
    const wanted = first.top ?? Math.min(Math.max(line, box.top + 120), box.bottom - 120);
    view.scrollTop += line - wanted;
  }, [first, scroller]);

  const format = (edit: Edit | null) => {
    if (edit && bodyRef.current) applyEdit(bodyRef.current, edit);
  };

  const onBodyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Keys that belong to an input method, e.g. while composing Japanese
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const selection = { start: el.selectionStart, end: el.selectionEnd };
    const empty = selection.start === selection.end;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'Enter' && !mod && !e.shiftKey && empty) {
      const edit = continueList(el.value, selection);
      if (edit) {
        e.preventDefault();
        format(edit);
      }
    } else if (mod && key === 'b') {
      e.preventDefault();
      format(toggleWrap(el.value, selection, '**'));
    } else if (mod && key === 'x' && (empty || e.shiftKey)) {
      // With text selected, Ctrl+X cuts, like everywhere else
      e.preventDefault();
      format(fence(el.value, selection));
    } else if (e.key === 'ArrowUp' && empty && !mod && !e.shiftKey && selection.start === 0) {
      e.preventDefault();
      titleRef.current?.focus();
    }
  };

  return (
    <div>
      <div
        role="toolbar"
        aria-label="Formatting"
        className="sticky top-14 z-10 -mx-2 mb-3 hidden bg-page pointer-coarse:flex"
      >
        {FORMATS.map(({ label, icon: Icon, edit }) => (
          <Button
            key={label}
            square
            className="w-12"
            aria-label={label}
            // Keeps the keyboard up and the selection in place
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const el = bodyRef.current;
              if (el) format(edit(el.value, { start: el.selectionStart, end: el.selectionEnd }));
            }}
          >
            <Icon />
          </Button>
        ))}
      </div>
      <textarea
        ref={titleRef}
        rows={1}
        value={text.title}
        onChange={(e) => change({ title: e.target.value.replace(/\n/g, ' ') })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const atEnd = e.currentTarget.selectionStart === text.title.length;
          if ((e.key === 'Enter' && !e.ctrlKey) || (e.key === 'ArrowDown' && atEnd)) {
            e.preventDefault();
            bodyRef.current?.focus({ preventScroll: true });
          }
        }}
        maxLength={500}
        aria-label="Title"
        placeholder="Title"
        autoComplete="off"
        className="block field-sizing-content w-full resize-none overflow-hidden bg-transparent text-[1.75rem] leading-[1.2] font-bold tracking-[-0.018em] outline-none open:text-[2.125rem]"
      />
      <textarea
        ref={bodyRef}
        value={text.content}
        onChange={(e) => change({ content: e.target.value })}
        onKeyDown={onBodyKeyDown}
        onSelect={({ currentTarget: el }) => {
          if (noteId !== null) saveCaret(noteId, el.selectionStart, el.selectionEnd);
        }}
        aria-label="Text"
        placeholder="Start writing. Markdown works: # heading, - list, - [ ] task."
        className="mt-6 block field-sizing-content min-h-[55dvh] w-full resize-none overflow-hidden bg-transparent pb-[35dvh] outline-none"
      />
    </div>
  );
};

export default NoteEditor;
