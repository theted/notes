// Text edits for the editor, as pure functions. An Edit replaces from..to with `insert` and leaves
// the selection at `select`; the editor applies it so that the browser's own undo still works.
export type Selection = { start: number; end: number };
export type Edit = { from: number; to: number; insert: string; select: Selection };

const lineStartAt = (text: string, at: number): number => text.lastIndexOf('\n', at - 1) + 1;
const lineEndAt = (text: string, at: number): number => {
  const end = text.indexOf('\n', at);
  return end === -1 ? text.length : end;
};

const LIST_ITEM = /^(\s*)(?:([-*+])|(\d+)([.)]))( +)(\[[ xX]\] +)?/;

// Enter inside a list starts the next item; on an empty item it ends the list
export const continueList = (text: string, { start, end }: Selection): Edit | null => {
  const from = lineStartAt(text, start);
  const line = text.slice(from, lineEndAt(text, start));
  const item = LIST_ITEM.exec(line);
  if (!item || start < from + item[0].length) return null;
  const [marker, indent, bullet, number, dot, gap, task] = item;
  if (line.trim() === marker.trim()) {
    return { from, to: from + line.length, insert: '', select: { start: from, end: from } };
  }
  const next = bullet ?? `${Number(number) + 1}${dot}`;
  const insert = `\n${indent}${next}${gap}${task ? '[ ] ' : ''}`;
  const at = start + insert.length;
  return { from: start, to: end, insert, select: { start: at, end: at } };
};

// Puts a marker in front of every selected line, or takes it off again if they all have it
export const toggleLines = (text: string, { start, end }: Selection, marker: string): Edit => {
  const from = lineStartAt(text, start);
  const to = lineEndAt(
    text,
    Math.max(start, end - (end > start && text[end - 1] === '\n' ? 1 : 0)),
  );
  const lines = text.slice(from, to).split('\n');
  const has = lines.every((line) => line.startsWith(marker));
  const changed = lines.map((line) => (has ? line.slice(marker.length) : marker + line));
  const insert = changed.join('\n');
  const shift = has ? -marker.length : marker.length;
  const last = from + insert.length;
  return {
    from,
    to,
    insert,
    select:
      start === end
        ? { start: Math.max(from, start + shift), end: Math.max(from, start + shift) }
        : { start: from, end: last },
  };
};

// Wraps the selection in a marker such as **, or unwraps it if it already is
export const toggleWrap = (text: string, { start, end }: Selection, marker: string): Edit => {
  const size = marker.length;
  const selected = text.slice(start, end);
  if (text.slice(start - size, start) === marker && text.slice(end, end + size) === marker) {
    return {
      from: start - size,
      to: end + size,
      insert: selected,
      select: { start: start - size, end: end - size },
    };
  }
  return {
    from: start,
    to: end,
    insert: marker + selected + marker,
    select: { start: start + size, end: end + size },
  };
};

// A code block around the selection, or an empty one with the caret inside
export const fence = (text: string, { start, end }: Selection): Edit => {
  const lead = start === lineStartAt(text, start) ? '' : '\n';
  const open = `${lead}\`\`\`javascript\n`;
  const selected = text.slice(start, end);
  const at = start + open.length;
  return {
    from: start,
    to: end,
    insert: `${open}${selected}\n\`\`\``,
    select: { start: at, end: at + selected.length },
  };
};

// Ticks or unticks the task whose list item starts at `at`; null if there's no task there
export const toggleTask = (text: string, at: number): string | null => {
  const box = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]/.exec(text.slice(at, at + 200));
  if (!box) return null;
  const mark = at + box[0].length - 2;
  return text.slice(0, mark) + (box[1] === ' ' ? 'x' : ' ') + text.slice(mark + 1);
};

// Where in the markdown a place in the rendered text is. `rendered` is the text shown before that
// place, within the block that starts at `from`. Walks both together and skips the markup, which
// is in the source but not on the page.
export const sourceOffset = (source: string, from: number, rendered: string): number => {
  let at = from;
  for (const char of rendered) {
    const blank = /\s/.test(char);
    let look = at;
    while (look < source.length && look - at < 400) {
      if (source[look] === char || (blank && /\s/.test(source[look]))) break;
      look++;
    }
    if (source[look] === char || (blank && /\s/.test(source[look] ?? ''))) at = look + 1;
  }
  return at;
};

// The API wants a title, so an untitled note takes its first line of text
export const titleFor = (title: string, content: string): string => {
  if (title.trim()) return title.trim();
  const line = content
    .split('\n')
    .map((l) =>
      l
        .replace(LIST_ITEM, '')
        .replace(/^[#>\s`*_-]+|[`*_]+$/g, '')
        .trim(),
    )
    .find(Boolean);
  if (!line) return 'Untitled';
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
};
