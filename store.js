// Saves on the phone (IndexedDB). `state` is the copy in memory that the screens read.
import { SETTINGS, TECHNIQUES } from './data/defaults.js';
import { mergeState, mergeList } from './backup.js';

export const KINDS = ['bags', 'brews', 'techniques'];
export const state = { bags: [], brews: [], techniques: [], settings: null, drive: null }; // drive: script link, PIN and what was sent. Only on this phone, never in a backup.
export const hooks = { changed() {} }; // called after every save of mine
let db;

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
// Runs all writes in one transaction and waits until they are really on disk.
function write(stores, fn) {
  return new Promise((ok, no) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error || new Error('Could not save'));
    fn(name => tx.objectStore(name));
  });
}

export async function open() {
  const r = indexedDB.open('coffee-app', 1);
  r.onupgradeneeded = () => { for (const k of [...KINDS, 'settings', 'photos']) r.result.createObjectStore(k, { keyPath: 'id' }); };
  db = await req(r);
  for (const k of [...KINDS, 'settings']) { const l = await req(db.transaction(k).objectStore(k).getAll()); if (k !== 'settings') { state[k] = l; continue; } const s = l.find(x => x.id === 'settings'); state.settings = s && { ...structuredClone(SETTINGS), ...s }; state.drive = l.find(x => x.id === 'drive') || null; }
  if (!state.settings) {
    const s = structuredClone(SETTINGS), t = structuredClone(TECHNIQUES);
    await write(['settings', 'techniques'], o => { o('settings').put(s); t.forEach(x => o('techniques').put(x)); });
    state.settings = s; state.techniques = t;
  }
  navigator.storage?.persist?.().catch(() => {});
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
// Always later than before, even if the clock of another phone was ahead.
const stamp = r => ({ ...r, updatedAt: new Date(Math.max(Date.now(), (Date.parse(r.updatedAt) || 0) + 1)).toISOString() });
const keep = (kind, r) => { const i = state[kind].findIndex(x => x.id === r.id); if (i < 0) state[kind].push(r); else state[kind][i] = r; };

/** Saves one record and returns it. */
export async function put(kind, rec) {
  const r = stamp({ ...rec, id: rec.id || newId() });
  await write([kind], o => o(kind).put(r));
  keep(kind, r); hooks.changed();
  return r;
}
/** Deleting marks the record, so a later sync cannot bring it back. */
export const remove = (kind, id) => put(kind, { ...state[kind].find(r => r.id === id), deleted: true });

export async function saveSettings(change) {
  const s = stamp({ ...state.settings, ...change });
  await write(['settings'], o => o('settings').put(s));
  state.settings = s; hooks.changed();
}
export async function saveDrive(change) {
  const d = { rev: 0, sent: {}, photos: [], on: false, blocked: false, error: '', last: null, ...state.drive, ...change, id: 'drive' };
  await write(['settings'], o => o('settings').put(d));
  state.drive = d;
}

/** Saves a bag. Photos it no longer uses are erased in the same step. */
export async function saveBag(bag, newPhotos = []) {
  const old = state.bags.find(b => b.id === bag.id)?.photoIds || [];
  const r = stamp({ ...bag, id: bag.id || newId() });
  await write(['bags', 'photos'], o => {
    newPhotos.forEach(p => o('photos').put(p));
    old.filter(id => !r.photoIds.includes(id)).forEach(id => o('photos').delete(id));
    o('bags').put(r);
  });
  keep('bags', r); hooks.changed();
  return r;
}
export const keepPhoto = p => write(['photos'], o => o('photos').put(p));
export const localPhoto = id => req(db.transaction('photos').objectStore('photos').get(id));

/** Removes a bag, its brews and its photos. */
export async function removeBag(id) {
  const bag = stamp({ ...state.bags.find(b => b.id === id), deleted: true, photoIds: [] });
  const old = state.bags.find(b => b.id === id).photoIds, brews = state.brews.filter(b => b.bagId === id && !b.deleted).map(b => stamp({ ...b, deleted: true }));
  await write(['bags', 'brews', 'photos'], o => { o('bags').put(bag); brews.forEach(b => o('brews').put(b)); old.forEach(p => o('photos').delete(p)); });
  keep('bags', bag); brews.forEach(b => keep('brews', b)); hooks.changed();
}

/** Adds records from a backup file or from Drive, newest wins. Returns true when something changed here. */
export async function loadBackup(data, fromDrive) {
  const photoKeys = await req(db.transaction('photos').objectStore('photos').getAllKeys());
  const m = mergeState(state, data), fresh = KINDS.flatMap(k => m[k].filter(r => !state[k].includes(r)).map(r => [k, r]));
  if (m.settings !== state.settings) fresh.push(['settings', m.settings]);
  const used = new Set(m.bags.filter(b => b.status === 'open' && !b.deleted).flatMap(b => b.photoIds)), drop = photoKeys.filter(k => !used.has(k));
  if (!fresh.length && !drop.length) return false;
  await write([...KINDS, 'settings', 'photos'], o => {
    // Looks again on disk: I may have saved the same record a moment ago.
    for (const [k, r] of fresh) { const g = o(k).get(r.id); g.onsuccess = () => { if (mergeList(g.result ? [g.result] : [], [r])[0] === r) o(k).put(r); }; }
    drop.forEach(k => o('photos').delete(k));
  });
  Object.assign(state, mergeState(state, data));
  if (!fromDrive) hooks.changed();
  return fresh.length > 0;
}
