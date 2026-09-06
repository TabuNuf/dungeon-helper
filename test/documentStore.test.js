const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DocumentStore, isSafeId } = require('../engine/documentStore');

// A store over two throwaway directories, so nothing here touches the repo.
function build(seed = {}, user = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-store-'));
  const contentDir = path.join(root, 'content');
  const userContentDir = path.join(root, 'user-content');
  for (const [dir, docs] of [[contentDir, seed], [userContentDir, user]]) {
    for (const [id, doc] of Object.entries(docs)) {
      fs.mkdirSync(path.join(dir, 'things'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'things', `${id}.json`), JSON.stringify(doc));
    }
  }
  return { store: new DocumentStore({ contentDir, userContentDir }), contentDir, userContentDir };
}

// Deliberately lossy: it fills in a missing `size`, which is how the tests
// below can tell normalization actually ran.
function normalize(id, input) {
  const src = input && typeof input === 'object' ? input : {};
  return { id, name: typeof src.name === 'string' ? src.name : id, size: Number.isFinite(src.size) ? src.size : 1 };
}

function withKind(seed, user) {
  const built = build(seed, user);
  built.store.registerKind('thing', { normalize, seedDir: 'things' });
  return built;
}

test('a kind needs a normalizer, and can only be registered once', () => {
  const { store } = build();
  assert.throws(() => store.registerKind('thing', {}), /normalize/);
  store.registerKind('thing', { normalize, seedDir: 'things' });
  assert.throws(() => store.registerKind('thing', { normalize, seedDir: 'things' }), /already registered/);
});

test('reading a kind nobody registered names the problem rather than returning undefined', () => {
  const { store } = build();
  assert.throws(() => store.get('thing', 'a'), /No module registered a 'thing' document kind/);
});

test('normalize runs on every load, so an old or partial file comes back complete', () => {
  // This is the entire migration story for documents -- there is no version
  // branch anywhere, just this.
  const { store } = withKind({ ancient: { name: 'Ancient' } });
  assert.deepEqual(store.get('thing', 'ancient'), { id: 'ancient', name: 'Ancient', size: 1 });
});

test('a user document shadows a built-in of the same id', () => {
  const { store } = withKind({ shared: { name: 'Shipped', size: 5 } }, { shared: { name: 'Mine', size: 9 } });
  assert.equal(store.get('thing', 'shared').name, 'Mine');
  assert.equal(store.list('thing').find((e) => e.id === 'shared').builtIn, true, 'still flagged as having a built-in');
});

test('deleting a shadowing document reveals the built-in again', () => {
  const { store, userContentDir } = withKind({ shared: { name: 'Shipped' } }, { shared: { name: 'Mine' } });
  assert.equal(store.delete('thing', 'shared'), true);
  assert.equal(store.get('thing', 'shared').name, 'Shipped');
  assert.equal(fs.existsSync(path.join(userContentDir, 'things', 'shared.json')), false);
});

test('deleting a document with no built-in removes it entirely', () => {
  const { store } = withKind({}, { mine: { name: 'Mine' } });
  assert.equal(store.delete('thing', 'mine'), true);
  assert.equal(store.get('thing', 'mine'), undefined);
  assert.equal(store.has('thing', 'mine'), false);
});

test('deleting a built-in is a no-op -- shipped documents are not the user\'s to remove', () => {
  const { store } = withKind({ shipped: { name: 'Shipped' } });
  assert.equal(store.delete('thing', 'shipped'), false);
  assert.equal(store.get('thing', 'shipped').name, 'Shipped');
});

test('save() writes one normalized file immediately, not on some later interval', () => {
  const { store, userContentDir } = withKind();
  store.save('thing', 'fresh', { name: 'Fresh' });

  const written = JSON.parse(fs.readFileSync(path.join(userContentDir, 'things', 'fresh.json'), 'utf8'));
  assert.deepEqual(written, { id: 'fresh', name: 'Fresh', size: 1 }, 'normalized, and carrying its own id');
});

test('a saved document is read back by a fresh store over the same directory', () => {
  const { store, contentDir, userContentDir } = withKind();
  store.save('thing', 'fresh', { name: 'Fresh', size: 7 });

  const reopened = new DocumentStore({ contentDir, userContentDir });
  reopened.registerKind('thing', { normalize, seedDir: 'things' });
  assert.deepEqual(reopened.get('thing', 'fresh'), { id: 'fresh', name: 'Fresh', size: 7 });
});

test('unusable ids are refused rather than sanitised into a different document', () => {
  assert.equal(isSafeId('temperate-inland'), true);
  assert.equal(isSafeId('char-1'), true);
  ['../escape', 'has/slash', 'has space', '.hidden', '', 'ünicode'].forEach((id) => {
    assert.equal(isSafeId(id), false, `${id} should be refused`);
  });

  const { store, userContentDir } = withKind();
  assert.equal(store.save('thing', '../escape', { name: 'Nope' }), null);
  assert.equal(fs.existsSync(path.join(path.dirname(userContentDir), 'escape.json')), false);
});

test('a corrupt file is skipped, and the rest of the catalog still loads', () => {
  const { contentDir, userContentDir } = build({ good: { name: 'Good' } });
  fs.writeFileSync(path.join(contentDir, 'things', 'broken.json'), '{ not json');

  const store = new DocumentStore({ contentDir, userContentDir });
  store.registerKind('thing', { normalize, seedDir: 'things' });

  assert.equal(store.get('thing', 'good').name, 'Good');
  assert.equal(store.has('thing', 'broken'), false);
});

test('an absent directory is an empty set, not a crash -- first run has no user content', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-store-'));
  const store = new DocumentStore({ contentDir: path.join(root, 'nope'), userContentDir: path.join(root, 'also-nope') });
  store.registerKind('thing', { normalize, seedDir: 'things' });
  assert.deepEqual(store.list('thing'), []);
});

test('the index is in natural id order, so char-2 comes before char-10', () => {
  const { store } = withKind({}, { 'char-10': { name: 'Ten' }, 'char-2': { name: 'Two' }, 'char-1': { name: 'One' } });
  assert.deepEqual(store.list('thing').map((e) => e.id), ['char-1', 'char-2', 'char-10']);
});

test('snapshot() carries every kind as an index plus the records themselves', () => {
  const { store } = withKind({ shipped: { name: 'Shipped' } }, { mine: { name: 'Mine' } });
  const snap = store.snapshot();

  assert.deepEqual(Object.keys(snap), ['thing']);
  assert.deepEqual(snap.thing.index.map((e) => e.id), ['mine', 'shipped']);
  assert.equal(snap.thing.records.shipped.name, 'Shipped');
  assert.equal(snap.thing.records.mine.name, 'Mine');
});

test('hasUser() distinguishes an authored document from a shipped one underneath', () => {
  // has() answers "can this id be resolved"; hasUser() answers "is there a
  // file of the user's here". Anything deciding whether a write would
  // clobber something a person made needs the second question: an *edited*
  // built-in resolves through has() to the shipped version underneath, so
  // has() would report "present" for a document the user has not written.
  const { store } = withKind({ shared: { name: 'Shipped' } }, {});
  assert.equal(store.has('thing', 'shared'), true);
  assert.equal(store.hasUser('thing', 'shared'), false);

  store.save('thing', 'shared', { name: 'Edited' });
  assert.equal(store.hasUser('thing', 'shared'), true);
});
