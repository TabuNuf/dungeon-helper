// Read/write API behind the backlog page at /gm/todos.html.
//
// Deliberately NOT a GameModule: this edits files in todos/, has nothing to
// do with game state, emits no events, and rides on no wire protocol. It
// lives outside modules/ so the module system stays exactly what
// Specification/ARCHITECTURE.md says it is.
//
// The on-disk shape (see todos/README.md): todos/open/<id>.json is one task,
// todos/order.json is the priority list of ids and the only place order is
// recorded.

const { jsonBody } = require('../lib/http');
const fs = require('fs');
const path = require('path');

const TODOS_DIR = path.join(__dirname, '..', 'todos');
const OPEN_DIR = path.join(TODOS_DIR, 'open');
const ORDER_FILE = path.join(TODOS_DIR, 'order.json');

// Ids become filenames, so they're validated rather than trusted: this both
// enforces the YYYY-MM-DD-slug convention and makes path traversal
// ("../../server") impossible by construction.
const ID_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Write via a temp file in the same directory + rename, which is atomic on
// POSIX. A crash mid-write can't leave a half-written task behind, and a
// reader never sees a truncated file.
function writeJson(file, value) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

function readAll() {
  const order = readJson(ORDER_FILE);
  const todos = {};
  for (const name of fs.readdirSync(OPEN_DIR)) {
    if (!name.endsWith('.json') || name.endsWith('.tmp')) continue;
    todos[name.slice(0, -5)] = readJson(path.join(OPEN_DIR, name));
  }

  // order.json and open/ can drift apart (a hand-edit, an interrupted save).
  // Surface it instead of silently picking a winner -- same rule CLAUDE.md
  // applies to the spec and the code disagreeing.
  const ids = Object.keys(todos);
  const warnings = [
    ...order.order.filter((id) => !todos[id])
      .map((id) => `order.json lists "${id}" but todos/open/${id}.json is missing.`),
    ...ids.filter((id) => !order.order.includes(id))
      .map((id) => `todos/open/${id}.json exists but is missing from order.json; shown last.`),
  ];

  // Shown order: order.json first (it's authoritative), then any orphan file
  // appended, so a task can never become invisible just by falling out of the
  // list.
  const shown = [
    ...order.order.filter((id) => todos[id]),
    ...ids.filter((id) => !order.order.includes(id)).sort(),
  ];

  return { order: shown, todos: shown.map((id) => todos[id]), warnings };
}

function validate(body) {
  if (!body || !Array.isArray(body.order) || !Array.isArray(body.todos)) {
    return 'Expected { order: [id], todos: [task] }.';
  }
  for (const todo of body.todos) {
    if (!todo || typeof todo !== 'object') return 'A task was not an object.';
    if (!ID_RE.test(todo.id || '')) return `Bad task id: ${JSON.stringify(todo.id)}.`;
    if (typeof todo.title !== 'string' || !todo.title.trim()) {
      return `Task "${todo.id}" has no title.`;
    }
    if (typeof todo.body !== 'string') return `Task "${todo.id}" has no body.`;
  }
  const ids = body.todos.map((t) => t.id);
  if (new Set(ids).size !== ids.length) return 'Two tasks share an id.';
  if (body.order.length !== ids.length || body.order.some((id) => !ids.includes(id))) {
    return 'order and todos disagree about which tasks exist.';
  }
  return null;
}

function mountTodosApi(app) {
  app.get('/api/todos', (req, res) => {
    try {
      res.json(readAll());
    } catch (err) {
      res.status(500).json({ error: String(err.message || err) });
    }
  });

  // One save writes the whole backlog: every task file, then order.json. It
  // never deletes a file that isn't in the payload -- the page has no delete,
  // so nothing legitimately needs removing, and that keeps a stale browser
  // tab from wiping a task added since it loaded.
  app.put('/api/todos', jsonBody(2 * 1024 * 1024), (req, res) => {
    const problem = validate(req.body);
    if (problem) return res.status(400).json({ error: problem });
    try {
      for (const todo of req.body.todos) {
        writeJson(path.join(OPEN_DIR, `${todo.id}.json`), todo);
      }
      writeJson(ORDER_FILE, {
        version: 1,
        updated: new Date().toISOString().slice(0, 10),
        order: req.body.order,
      });
      res.json(readAll());
    } catch (err) {
      res.status(500).json({ error: String(err.message || err) });
    }
  });
}

module.exports = { mountTodosApi, ID_RE };
