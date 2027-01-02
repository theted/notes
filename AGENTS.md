# Notes: guide for agents

What the repo looks like, how the parts work together, and what to run before a pull request.

## Overview

- A notes app without accounts: the password is the login, and each password has its own notebook.
- Backend: Node, Express 5 and SQLite through Sequelize, in TypeScript.
- Frontend: React 19, Vite, Tailwind 4 and TanStack Query, in TypeScript.
- Live at notes.sundbergsolutions.se. A push to master deploys, so saved notes, the API and the stored browser data have to keep working with what's out there.

## Layout

`backend/src/`

- `server.ts` starts the app, `app.ts` sets it up, `routes/` answers the requests.
- `auth.ts` finds the notebook for a password; `guessLimit.ts` limits how many unknown ones a connection may try.
- `notes.ts` reads and writes notes. `search.ts` ranks them. `orm.ts` has the models, and adds missing columns at start: there are no other migrations.
- `ai.ts` and `remixQuota.ts` do the remixes; the prompts are in `personas/`.
- `errors.ts`: throw an `HttpError` to answer with a status. Its `message` is shown to the person using the app; anything else that's thrown becomes a bare 500.

`frontend/src/`

- `components/Book.tsx` is the shell for every route: the cover (sign-in, or the list) and the page next to it. It never unmounts, so the search and the scroll position survive.
- `components/NoteIndex.tsx` is the list: `SearchBar`, `NoteRow` and `IndexFooter` are its parts. `hooks/useRowMotion.ts` moves the rows when they change.
- `components/NotePage.tsx` shows one note. `hooks/useWriting.ts` goes between reading and writing, `hooks/useNoteActions.ts` remixes and deletes.
- `hooks/useDraftUpkeep.ts` saves what was left behind and what's open when the tab goes away; `hooks/useSignOut.ts` asks before unsaved text is thrown away.
- `lib/autosave.ts` decides when to save, `lib/session.ts` keeps it going after the page is left, `lib/drafts.ts` keeps unsaved text on the device, and `lib/tabs.ts` says which other tabs are open.
- `lib/editing.ts` holds the text edits (lists, bold, tasks) as pure functions; `lib/places.ts` maps between rendered text and Markdown.
- `config/voices.ts`: the remix voices. `config/shortcuts.ts`: what the shortcuts dialog lists.
- `index.css`: the colours and the base. `styles/note.css`: type sizes and the look of a rendered note. `styles/motion.css` and `lib/motion.ts`: what moves.

## Rules that aren't obvious

- **Saving:** send `baseUpdatedAt` with every update. The server answers 409 with the current note if it changed since, and nothing is overwritten. A new note takes a `createKey`, and the same key never makes a second note.
- **Unsaved text belongs to the tab it was typed in.** Another tab only takes it over once that tab has closed. Signing out asks first if any tab has text that can't be saved, and so does closing the tab.
- **Stored browser data:** `password`, `userId`, `notes-theme`, `notes-rq-cache-v2`, `noteDraft:<id>:<tab>`, `noteCursorStart:<id>` and `noteCursorEnd:<id>`. Signing out clears all but the theme.
- **Rendering notes:** raw HTML in a note is never rendered (`skipHtml`). `frontend/nginx.conf` sends a Content-Security-Policy without inline scripts, which is why `public/theme.js` is a file. nginx drops inherited headers in any location that has its own `add_header`, so they are repeated.
- **Light and dark:** use the colour tokens in `index.css`. The theme button sets `data-theme` on `<html>`; setting `color-scheme` from JavaScript doesn't work, because the build turns `light-dark()` into variables.
- **Motion never delays.** Things are where they belong at once and only look like they're travelling. Nothing moves before the first touch or key. Reduced motion is handled by the rule in `index.css`, and by `prefersStill` for what's animated from JavaScript.
- **Yellow** marks what was searched for, and nothing else.
- **Docker:** the images install with `npm ci` from the lockfile in their own folder. Run `npm run lock` after changing dependencies. A new config file in `frontend/` needs its own COPY line in the Dockerfile.

## Style

- TypeScript in strict mode, no `any`, `const` arrow functions.
- Comments say why, not what.
- Text in the app is plain and short, and an error says what to do next.
- Everything works at 390 px and 1440 px, by keyboard, and with reduced motion.

## Before a pull request

```bash
npm run format && npm run lint && npm test && npm run build
```

Tests use a temporary database. Never point them at a real one.
