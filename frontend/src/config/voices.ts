// The remix personas (backend/src/personas), plus the plain original: each with the sign-in
// headline in its voice, the ink its notes are written in while it's at work, and the sample note
// as that persona actually rewrote it
export type Voice = {
  id: string;
  label: string;
  lines: readonly [string, string];
  // The colour this voice writes in
  ink: string;
  sample: string;
};

// One lightness per page colour, so every voice reads equally well on it
const ink = (chroma: number, hue: number): string =>
  `light-dark(oklch(0.43 ${chroma} ${hue}), oklch(0.83 ${chroma} ${hue}))`;

export const VOICES: readonly Voice[] = [
  {
    id: 'plain',
    label: 'Plain',
    lines: ['Write it down.', 'Find it in a keystroke.'],
    ink: 'var(--ink)',
    sample: 'Water the monstera on Friday.\n\nRepot the basil when the roots show.',
  },
  {
    id: 'bard',
    label: 'Bard',
    lines: ['Set down thy thoughts,', 'and find them anon.'],
    ink: ink(0.11, 330),
    sample:
      'Upon the coming of Friday, thou shalt bestow water unto the monstera, that it may flourish.\n\nAnd when the roots of the basil doth appear, repot it forthwith.',
  },
  {
    id: 'corporate',
    label: 'Corporate',
    lines: ['Capture the insight.', 'Retrieve it at scale.'],
    ink: ink(0.1, 250),
    sample:
      'Action item: water the monstera by Friday.\n\nTask: repot the basil once root growth is visible.',
  },
  {
    id: 'funny',
    label: 'Funny',
    lines: ['Write it down.', 'Future you says thanks.'],
    ink: ink(0.1, 65),
    sample:
      "Friday: give the monstera its weekly spa treatment, aka water.\n\nBasil's roots getting crowded? Upgrade its digs before it starts sending eviction notices.",
  },
  {
    id: 'noir',
    label: 'Noir',
    lines: ['The note was short.', 'The search, shorter.'],
    ink: ink(0.012, 250),
    sample:
      "Friday. The monstera needed a drink. No use waiting for rain in this town.\n\nThe basil's roots would tell the story. When they peeked out, I'd move it to a new home.",
  },
  {
    id: 'overfriendly',
    label: 'Overfriendly',
    lines: ['Jot it down, friend!', "We'll find it together!"],
    ink: ink(0.13, 5),
    sample:
      "Hey you! Just a little reminder to give the monstera some water on Friday. It'll be so happy!\n\nAnd when the basil's roots peek out, it's time for a cozy new pot. You've got this! 🌿",
  },
  {
    id: 'pirate',
    label: 'Pirate',
    lines: ['Ink it down, matey.', 'Find yer treasure fast.'],
    ink: ink(0.09, 195),
    sample:
      "Arr, come Friday, ye'll be waterin' the monstera, lest she wither like a ship in a drought.\n\nWhen the basil's roots be pokin' out, it's time to repot her, savvy?",
  },
  {
    id: 'sarcastic',
    label: 'Sarcastic',
    lines: ['Write it down.', 'Or just remember. Sure.'],
    ink: ink(0.12, 295),
    sample:
      "Water the monstera on Friday. Because apparently, it can't manage a sip on its own.\n\nRepot the basil when the roots show up. As if basil roots have a schedule or something.",
  },
  {
    id: 'silly',
    label: 'Silly',
    lines: ['Scribble it down.', 'Boop. Ta-da, found it!'],
    ink: ink(0.11, 125),
    sample:
      "Friday is the grand splash-fest for the mighty monstera! 💦\n\nWhen the basil's roots peek out like curious little spaghetti noodles, it's big move day.",
  },
  {
    id: 'summary-scholar',
    label: 'Summary scholar',
    lines: ['In summary:', 'write once, find fast.'],
    ink: ink(0.08, 175),
    sample: '- Water the monstera on Friday\n- Repot the basil when roots appear',
  },
  {
    id: 'zen',
    label: 'Zen',
    lines: ['Breathe. Write it down.', 'It will be found.'],
    ink: ink(0.08, 155),
    sample:
      'On Friday, water the monstera. Notice how the leaves respond.\n\nRepot the basil when its roots appear. Ease it gently into new soil.',
  },
];

export const PLAIN = VOICES[0];

// A persona the backend knows but this list doesn't still gets a place in the list, in plain ink
export const voiceFor = (id: string): Voice =>
  VOICES.find((v) => v.id === id) ?? {
    ...PLAIN,
    id,
    label: `${id.charAt(0).toUpperCase()}${id.slice(1).replace(/-/g, ' ')}`,
  };
