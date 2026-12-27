export const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';

export type Shortcut = { keys: string[]; does: string };
export type ShortcutGroup = { title: string; shortcuts: Shortcut[] };

// What the shortcuts dialog shows. The handling is in components/Book.tsx (everywhere),
// NoteIndex.tsx (the list) and NoteEditor.tsx (while writing); keep README.md in step.
export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Anywhere',
    shortcuts: [
      { keys: [`${MOD} I`, `${MOD} K`, '/'], does: 'Search' },
      { keys: [`${MOD} Space`, 'N'], does: 'New note, from the list' },
      { keys: ['J', 'K'], does: 'Next or previous note' },
      { keys: ['?'], does: 'These shortcuts' },
    ],
  },
  {
    title: 'Searching',
    shortcuts: [
      { keys: ['Enter'], does: 'Open the first match, or start a note with that title' },
      { keys: ['Shift Enter'], does: 'Start a note with that title anyway' },
      { keys: ['↓', '↑'], does: 'Move through the notes' },
      { keys: [`${MOD} X`], does: 'Jump to the first note' },
      { keys: ['Esc'], does: 'Clear the search' },
    ],
  },
  {
    title: 'Reading a note',
    shortcuts: [
      { keys: [`${MOD} Space`, 'E'], does: 'Edit. Double-click a word to start right there' },
      { keys: ['Esc', '←'], does: 'Back to the list' },
      { keys: [`${MOD} X`], does: 'Delete, after asking' },
    ],
  },
  {
    title: 'Writing',
    shortcuts: [
      { keys: [`${MOD} Space`, 'Esc'], does: 'Done' },
      { keys: [`${MOD} S`], does: 'Save now. It also saves by itself' },
      { keys: [`${MOD} B`], does: 'Bold' },
      { keys: [`${MOD} X`], does: 'Code block, when no text is selected' },
      { keys: [`${MOD} Shift X`], does: 'Code block around the selection' },
    ],
  },
];
