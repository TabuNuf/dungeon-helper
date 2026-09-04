# todos/

- **`open/<id>.json`** — one open task per file:
  `{ id, title, created, status, body }`, `body` being markdown. `id` matches
  the filename (`YYYY-MM-DD-slug`). The files carry no priority.
- **`order.json`** — priority, and only priority: `{ version, updated, order }`
  where `order` is a list of ids, highest priority first. Reordering the
  backlog touches this file alone. Every id here must have a file in `open/`,
  and every file in `open/` must appear here.
- **`archive/`** — finished tasks, one markdown file each, kept as the record
  of what's been fixed. Nothing reads this directory automatically; it is not
  scanned, listed, or grepped as part of normal work. Pull a file back out by
  hand if you need it.

## Editing

Start the app (`npm start`) and open **http://localhost:3000/gm/todos.html** to
drag tasks into a new priority order, edit a title or body, and add new tasks.
Save writes straight back to these files. The page is `public/gm/todos.html`;
its API is `tools/todosApi.js`, which is deliberately not a `GameModule` — it
edits files, not game state.

Editing the files by hand is equally fine. The page refetches whenever it
regains focus (unless it has unsaved edits), so a tab left open won't clobber
a change made from an editor.

This replaced an earlier `INDEX.md` + one-markdown-file-per-task layout, and a
brief single `todos.json` holding every open task. Splitting them back apart
keeps each read and write scoped to one task.

Separate from `DEPLOYMENT-TODO.md`, which is specifically the path to hosting
this online.
