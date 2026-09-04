// Backlog editor. Loads todos/ over /api/todos, lets the GM reorder by
// dragging, edit a task in place, and add new ones, then writes the whole
// backlog back with one PUT.
//
// Not a UIModule: this page isn't the GM panel and holds no game state, so
// it doesn't touch the websocket or the module registry at all.

(function () {
  const list = document.getElementById('list');
  const detail = document.getElementById('detail');
  const empty = document.getElementById('empty');
  const fTitle = document.getElementById('f-title');
  const fBody = document.getElementById('f-body');
  const fId = document.getElementById('f-id');
  const fCreated = document.getElementById('f-created');
  const saveBtn = document.getElementById('save');
  const newBtn = document.getElementById('new-task');
  const saveState = document.getElementById('save-state');
  const warnings = document.getElementById('warnings');

  // todos[] is the working copy: its array order *is* the priority order, so
  // reordering is just moving an element. Whole task objects are kept intact
  // rather than picked apart into known fields, so anything the server grows
  // later survives a round trip through this page.
  let todos = [];
  let selectedId = null;
  let dirty = false;

  function setDirty(value) {
    dirty = value;
    saveBtn.disabled = !value;
    saveState.textContent = value ? 'Unsaved changes' : 'Saved';
    saveState.className = `badge ${value ? 'dirty' : 'saved'}`;
  }

  function showWarnings(messages) {
    warnings.hidden = !messages.length;
    warnings.textContent = messages.join(' ');
  }

  function render() {
    list.textContent = '';
    for (const todo of todos) {
      const li = document.createElement('li');
      li.draggable = true;
      li.dataset.id = todo.id;
      if (todo.id === selectedId) li.classList.add('selected');

      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = todo.title;
      const date = document.createElement('span');
      date.className = 'date';
      date.textContent = todo.created || '';

      li.append(title, date);
      list.append(li);
    }
    renderDetail();
  }

  function renderDetail() {
    const todo = todos.find((t) => t.id === selectedId);
    detail.hidden = !todo;
    empty.hidden = !!todo;
    if (!todo) return;
    fTitle.value = todo.title;
    fBody.value = todo.body;
    fId.textContent = todo.id;
    fCreated.textContent = todo.created ? `created ${todo.created}` : '';
  }

  // --- selection + editing -------------------------------------------------

  list.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    selectedId = li.dataset.id;
    render();
  });

  fTitle.addEventListener('input', () => {
    const todo = todos.find((t) => t.id === selectedId);
    if (!todo) return;
    todo.title = fTitle.value;
    // Keep the list label in step without a full re-render, which would
    // steal focus from the field being typed into.
    const li = list.querySelector(`li[data-id="${CSS.escape(todo.id)}"] .title`);
    if (li) li.textContent = todo.title;
    setDirty(true);
  });

  fBody.addEventListener('input', () => {
    const todo = todos.find((t) => t.id === selectedId);
    if (!todo) return;
    todo.body = fBody.value;
    setDirty(true);
  });

  // --- drag to reprioritize ------------------------------------------------

  let dragId = null;

  list.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    dragId = li.dataset.id;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });

  list.addEventListener('dragend', () => {
    dragId = null;
    render();
  });

  list.addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    const over = e.target.closest('li');
    if (!over || over.dataset.id === dragId) return;

    const from = todos.findIndex((t) => t.id === dragId);
    let to = todos.findIndex((t) => t.id === over.dataset.id);
    if (from < 0 || to < 0) return;

    // Drop above or below the row under the cursor depending on which half
    // it's over, so a row can be dragged to either end of the list.
    const box = over.getBoundingClientRect();
    if (e.clientY > box.top + box.height / 2) to += 1;
    if (to > from) to -= 1;
    if (to === from) return;

    todos.splice(to, 0, todos.splice(from, 1)[0]);
    setDirty(true);

    // Re-render mid-drag so the list shows the new order live; the dragged
    // row keeps its class so it stays dimmed.
    render();
    const moved = list.querySelector(`li[data-id="${CSS.escape(dragId)}"]`);
    if (moved) moved.classList.add('dragging');
  });

  // --- new task ------------------------------------------------------------

  function slugify(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  newBtn.addEventListener('click', () => {
    const title = prompt('Title for the new task?');
    if (!title || !title.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    let slug = slugify(title).slice(0, 60) || 'untitled';
    // Ids are filenames, so they have to be unique; collisions are rare
    // enough that a numeric suffix is fine.
    let id = `${today}-${slug}`;
    for (let n = 2; todos.some((t) => t.id === id); n += 1) id = `${today}-${slug}-${n}`;

    // New tasks land at the bottom, matching CLAUDE.md's "append at lowest
    // priority" rule for anything not explicitly prioritized.
    todos.push({ id, title: title.trim(), created: today, status: 'open', body: '' });
    selectedId = id;
    setDirty(true);
    render();
    fBody.focus();
  });

  // --- load + save ---------------------------------------------------------

  function apply(data) {
    todos = data.todos;
    showWarnings(data.warnings || []);
    if (!todos.some((t) => t.id === selectedId)) selectedId = null;
    setDirty(false);
    render();
  }

  async function load() {
    try {
      const res = await fetch('/api/todos');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      apply(await res.json());
    } catch (err) {
      saveState.textContent = `Load failed: ${err.message}`;
      saveState.className = 'badge error';
    }
  }

  async function save() {
    saveBtn.disabled = true;
    saveState.textContent = 'Saving…';
    saveState.className = 'badge';
    try {
      const res = await fetch('/api/todos', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: todos.map((t) => t.id), todos }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      apply(data);
    } catch (err) {
      saveState.textContent = `Save failed: ${err.message}`;
      saveState.className = 'badge error';
      saveBtn.disabled = false;
    }
  }

  saveBtn.addEventListener('click', save);

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      if (dirty) save();
    }
  });

  // Claude edits these same files from the terminal, so a tab left open all
  // day goes stale. Refetch on focus when there's nothing unsaved to lose.
  window.addEventListener('focus', () => { if (!dirty) load(); });

  window.addEventListener('beforeunload', (e) => {
    if (dirty) e.preventDefault();
  });

  load();
})();
