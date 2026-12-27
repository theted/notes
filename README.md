# Notes

Notes in Markdown that save while you type, with a search that forgives typos.

![A notebook: the list of notes on a petrol cover to the left, and a travel plan with headings, ticked tasks and a table on the page next to it](docs/screenshot.webp)

![A search in dark mode: the matching note open next to the list, with the words that were searched for marked in yellow](docs/screenshot-note.webp)

### Features

- **Your password is your notebook.** There are no accounts: each password opens its own notes, and a new one starts an empty notebook.
- **Saves by itself.** The status line says where your text is. Without a connection, or if the tab closes too early, the text stays on the device and is saved later. If a note was changed on two devices, you see both versions and pick one.
- **Search that finds it anyway.** It looks through titles and text, ignores case and accents, and falls back to near matches when you mistype. The match shows next to the list with the words marked, and Enter opens it. If nothing matches, Enter starts a note with that title.
- **Reading and writing in the same place.** Double-click a word to edit right there, tick tasks while reading, and find your way in long notes with the outline in the margin.
- **Remix.** AI rewrites a note in another voice, such as a pirate, a noir detective or a summary. The original is kept, and you can put it back.
- **Works from the keyboard**, on a phone, and in light and dark.

### Keyboard shortcuts

Press `?` in the app for this list. On a Mac, `Ctrl` is `⌘`.

| Where          | Keys                    | What it does                                              |
| -------------- | ----------------------- | --------------------------------------------------------- |
| Anywhere       | `Ctrl I`, `Ctrl K`, `/` | Search                                                    |
|                | `J`, `K`                | Next or previous note                                     |
|                | `N`                     | New note                                                  |
| The list       | `Ctrl Space`            | New note                                                  |
|                | `↑`, `↓`                | Move through the notes; above the first one is the search |
|                | `Enter`, `Space`, `→`   | Open the note                                             |
|                | `Ctrl X`                | Jump to the first note                                    |
| Searching      | `Enter`                 | Open the first match, or start a note with that title     |
|                | `Shift Enter`           | Start a note with that title anyway                       |
|                | `Esc`                   | Clear the search                                          |
| Reading a note | `Ctrl Space`, `E`       | Edit, with the caret where it was last time               |
|                | `Esc`, `←`              | Back to the list                                          |
|                | `Ctrl X`                | Delete, after asking                                      |
| Writing        | `Ctrl Space`, `Esc`     | Done                                                      |
|                | `Ctrl S`                | Save now                                                  |
|                | `Ctrl B`                | Bold                                                      |
|                | `Ctrl X`                | Code block. With text selected it cuts, as usual          |
|                | `Ctrl Shift X`          | Code block around the selected text                       |
|                | `Enter` in a list       | Next item; on an empty item it ends the list              |

Single-letter keys work whenever you aren't typing.

### Stack

- Backend: Node.js 24, Express 5, SQLite through Sequelize, TypeScript.
- Frontend: React 19, Vite 8, Tailwind 4, TanStack Query, TypeScript.
- Docker: one image each for the backend and the frontend, with SQLite on a volume.

### Development

Needs Node 22.18 or newer.

```bash
npm ci
cp backend/.env.example backend/.env   # then adjust it if you need to
npm run dev:backend    # http://localhost:4000/api
npm run dev:frontend   # http://localhost:5173
```

```bash
npm test             # both packages; uses a temporary database
npm run lint
npm run format
npm run build
```

After changing dependencies, run `npm run lock`. It refreshes the lockfile in the root and the ones in `backend/` and `frontend/`, which the Docker images install from.

### Signing in

- The app keeps the password in the browser and sends it as `X-Password`. The backend looks up its SHA-256 hash, and every query is limited to that notebook.
- A new notebook needs a password of at least 8 characters. Older, shorter ones keep working.
- One connection can try 10 unknown passwords, and gets one more try every 6 minutes (`UNKNOWN_PASSWORDS_PER_HOUR`). Opening a notebook that exists doesn't count.

### Docker

- `docker compose up --build` serves the app on http://localhost:8086. The frontend's nginx proxies `/api` to the backend, which isn't published.
- The SQLite database is in the volume `notes_data`, at `/data/notes.db` in the backend container.
- Production is notes.sundbergsolutions.se, deployed by `.github/workflows/deploy.yml` on every push to master.
