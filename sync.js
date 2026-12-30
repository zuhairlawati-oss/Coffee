// Talks to my Google script: saving to Drive, photos, reading labels and recipes. No screen code.
import { state, KINDS, saveDrive, loadBackup, localPhoto, keepPhoto, newId } from './store.js';
import { checkData } from './backup.js';

export const LINK = /^https:\/\/script\.google\.com\/(a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/exec$/;
const PART = 100; // records in one request: small requests arrive, large ones may not
const wait = ms => new Promise(r => setTimeout(r, ms));
const stop = (code, message) => Object.assign(new Error(message), { code });

async function post(q, to, ms) {
  let r;
  try {
    r = await fetch(to.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...q, pin: to.pin }), redirect: 'follow', signal: AbortSignal.timeout(ms) });
  } catch {
    if (!navigator.onLine) throw stop('offline', 'No internet right now.');
    throw stop('lost', 'No answer from the script. Check the internet and the link, and that the script is deployed for "Anyone".');
  }
  let a;
  try { a = JSON.parse(await r.text()); } catch { throw stop('link', 'The link opens something else than the script. Copy the web app link again, it ends in /exec, and deploy for "Anyone".'); }
  if (!a?.ok) throw stop(a?.code || 'script', a?.message || 'The script had a problem.');
  return a;
}
/** One request, tried twice when the answer got lost. Every one of these is safe to repeat. */
export async function call(q, to = state.drive, ms = 60000) {
  try { return await post(q, to, ms); } catch (e) { if (e.code !== 'lost') throw e; await wait(800); return post(q, to, ms); }
}
/** Reading and searching costs money, so a lost answer is fetched again, never asked again. */
export async function slow(q) {
  const job = newId(), until = Date.now() + 240000;
  try { return await post({ ...q, job }, state.drive, 170000); } catch (e) { if (e.code !== 'lost') throw e; }
  for (;;) {
    await wait(4000);
    try { return await post({ action: 'result', job }, state.drive, 30000); } catch (e) {
      if (!['waiting', 'lost', 'offline'].includes(e.code)) throw e;
      if (Date.now() > until) throw stop('lost', 'The answer did not arrive. Please try again.');
    }
  }
}

const key = (k, r) => k + '/' + r.id;
const unsent = () => [...KINDS.flatMap(k => state[k].map(r => [k, r])), ['settings', state.settings]].filter(([k, r]) => state.drive.sent[key(k, r)] !== r.updatedAt);
const openPhotos = () => state.bags.filter(b => !b.deleted && b.status === 'open').flatMap(b => b.photoIds);
export const pending = () => unsent().length > 0;

function toText(buffer) {
  const b = new Uint8Array(buffer); let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}
export async function sendPhoto(p) {
  if (state.drive.photos.includes(p.id)) return;
  await call({ action: 'savePhoto', id: p.id, side: p.side, data: toText(p.data) });
  await saveDrive({ photos: [...state.drive.photos, p.id] });
}
/** A photo from the phone, or from Drive after a reinstall. Null when it is out of reach. */
export async function getPhoto(id) {
  const p = await localPhoto(id);
  if (p || !state.drive?.on) return p || null;
  try {
    const r = await post({ action: 'getPhoto', id }, state.drive, 20000), photo = { id, side: r.side, type: 'image/jpeg', data: Uint8Array.from(atob(r.data), c => c.charCodeAt(0)).buffer };
    await keepPhoto(photo);
    return photo;
  } catch { return null; }
}

async function once() {
  let got = false;
  for (let round = 0; round === 0 || unsent().length; round++) {
    const part = unsent().slice(0, PART), changes = {};
    for (const [k, r] of part) if (k === 'settings') changes.settings = r; else (changes[k] ||= []).push(r);
    const a = await call({ action: 'save', rev: state.drive.rev, changes });
    let sent = { ...state.drive.sent, ...Object.fromEntries(part.map(([k, r]) => [key(k, r), r.updatedAt])) };
    if (a.sendAll) sent = {}; // the file in Drive was removed or is older: send everything again
    if (a.data) {
      const bad = checkData(a.data);
      if (bad) throw stop('data', bad);
      got = await loadBackup(a.data, true) || got;
      for (const k of KINDS) for (const r of a.data[k]) sent[key(k, r)] = r.updatedAt;
      if (a.data.settings) sent['settings/settings'] = a.data.settings.updatedAt;
    }
    await saveDrive({ rev: a.rev, sent, ...(a.sendAll ? { photos: [] } : {}) });
  }
  const need = openPhotos();
  for (const id of need) if (!state.drive.photos.includes(id)) { const p = await localPhoto(id); if (p) await sendPhoto(p); }
  await saveDrive({ photos: state.drive.photos.filter(id => need.includes(id)), last: new Date().toISOString(), error: '' });
  return got;
}

let running = null, again = false;
/** Saves what changed and brings in what is new. Returns true when something new came in. Never throws. */
export function sync() {
  if (!state.drive?.on || state.drive.blocked) return Promise.resolve(false);
  if (running) { again = true; return running; }
  running = (async () => {
    let got = false;
    try { do { again = false; got = await once() || got; } while (again); } catch (e) {
      // Wrong PIN: stop trying, or the script locks for an hour. Testing the connection starts it again.
      if (e.code !== 'offline') await saveDrive({ error: e.code ? e.message : 'Something went wrong while saving.', blocked: ['pin', 'setup'].includes(e.code) }).catch(() => {});
      if (!e.code) console.error(e);
    } finally { running = null; }
    return got;
  })();
  return running;
}
