// Backup file: build, check, merge. No screen code and no storage code.
import { SCHEMA } from './data/defaults.js';

const KINDS = ['bags', 'brews', 'techniques'];
const isDate = s => typeof s === 'string' && !Number.isNaN(Date.parse(s));
const isNum = n => typeof n === 'number' && Number.isFinite(n);
const clock = t => /^\d{1,2}:[0-5]\d$/.test(t);

export function buildBackup(state, now = new Date()) {
  return JSON.stringify({ app: 'coffee-app', schemaVersion: SCHEMA, savedAt: now.toISOString(), bags: state.bags, brews: state.brews, techniques: state.techniques, settings: state.settings }, null, 1);
}

const okRec = r => r && typeof r === 'object' && typeof r.id === 'string' && r.id && isDate(r.updatedAt);
const okTechnique = t => typeof t.name === 'string' && Array.isArray(t.pours) && t.pours.length > 0 &&
  t.pours.every(p => p && clock(p.time) && isNum(p.to)) && ['light', 'medium', 'dark'].every(k => t.start?.[k] && isNum(t.start[k].grind) && isNum(t.start[k].temp));
const okBrew = b => typeof b.bagId === 'string' && typeof b.techniqueId === 'string' && isNum(b.grind) && isNum(b.temp) && isDate(b.brewedAt) &&
  (b.status === 'waiting' || (b.status === 'rated' && Number.isInteger(b.score) && b.score >= 1 && b.score <= 10)) && Array.isArray(b.tastes) && okTechnique(b.technique || {});
const okBag = b => typeof b.name === 'string' && ['open', 'finished'].includes(b.status) && isDate(b.createdAt) && Array.isArray(b.photoIds);
const okSettings = s => s.gear && ['grinder', 'dripper', 'kettle', 'paper'].every(k => typeof s.gear[k] === 'string') &&
  ['grindRange', 'grindLimits'].every(k => Array.isArray(s[k]) && s[k].length === 2 && s[k].every(isNum) && s[k][0] < s[k][1]);

/** Checks the records themselves. Returns a problem in plain words, or nothing. Settings may be missing in a new Drive copy. */
export function checkData(d) {
  if (d.settings?.schemaVersion > SCHEMA) return 'The copy in Drive is from a newer version of the app. Update the app first.';
  const ok = KINDS.every(k => Array.isArray(d[k])) && d.bags.every(b => okRec(b) && okBag(b)) && d.brews.every(b => okRec(b) && okBrew(b)) && d.techniques.every(t => okRec(t) && okTechnique(t)) && (!d.settings || (okRec(d.settings) && okSettings(d.settings)));
  return ok ? '' : 'The saved copy is damaged, so nothing was loaded.';
}

/** Reads a backup file. Returns { data } or { error } in plain words. */
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { return { error: 'This file is not a coffee app backup.' }; }
  if (!d || d.app !== 'coffee-app' || KINDS.some(k => !Array.isArray(d[k])) || !d.settings || !isDate(d.savedAt)) return { error: 'This file is not a coffee app backup.' };
  if (d.schemaVersion > SCHEMA) return { error: 'This backup is from a newer version of the app. Update the app first.' };
  const error = checkData(d);
  return error ? { error } : { data: d };
}

/** Merge by id, newest updatedAt wins. Deleted records travel too, so they stay deleted. */
export function mergeList(mine, theirs) {
  const m = new Map(mine.map(r => [r.id, r]));
  for (const r of theirs) if (!m.has(r.id) || Date.parse(r.updatedAt) > Date.parse(m.get(r.id).updatedAt)) m.set(r.id, r);
  return [...m.values()];
}
export function mergeState(state, data) {
  const out = Object.fromEntries(KINDS.map(k => [k, mergeList(state[k], data[k])]));
  out.settings = data.settings && Date.parse(data.settings.updatedAt) > Date.parse(state.settings.updatedAt) ? data.settings : state.settings;
  return out;
}
