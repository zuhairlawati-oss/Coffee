// Which technique fits a coffee, adjusted copies, and scaling recipes. No screen code.
import { FIT_RULES, ADJUST_RULES, GRIND_WORDS, TEMP_MIN, TEMP_MAX, DOSE, WATER } from './data/defaults.js';
import { rated, roastKey, byDate, sameWay, madeWith } from './learn.js';

export function processKind(text) {
  const t = (text || '').toLowerCase();
  if (/anaerob|carbonic|ferment|macerat/.test(t)) return 'anaerobic';
  if (/pulped|honey|semi/.test(t)) return 'honey';
  if (/natural|unwashed|\bdry\b/.test(t)) return 'natural';
  if (/washed|\bwet\b/.test(t)) return 'washed';
  return '';
}
export function altitude(text) {
  const n = (String(text || '').replace(/(\d)[,.\s](?=\d{3}\b)/g, '$1').match(/\d{3,4}/g) || []).map(Number);
  return n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null;
}
const usable = t => t.active && !t.deleted;
const avg = list => list.reduce((a, b) => a + b.score, 0) / list.length;
const matches = (rule, bag) => (!rule.roast || rule.roast.includes(bag.roast)) && (!rule.process || rule.process.includes(processKind(bag.process))) &&
  (!rule.minAltitude || (altitude(bag.altitude) || 0) >= rule.minAltitude);

/** Own scores on similar coffees first (3 cups or more), then the estimates. */
export function bestFit({ bag, techniques, bags, brews, settings, exclude }) {
  const like = new Set(bags.filter(b => !b.deleted && roastKey(b.roast) === roastKey(bag.roast) && processKind(b.process) === processKind(bag.process)).map(b => b.id));
  const scored = techniques.filter(usable).map(t => {
    const l = brews.filter(b => rated(b) && sameWay(t, madeWith(b)) && like.has(b.bagId) && b.grinder === settings.gear.grinder && b.dripper === settings.gear.dripper);
    return { technique: t, score: l.length >= 3 ? avg(l) : null, cups: l.length };
  });
  const list = scored.filter(s => s.technique.id !== exclude);
  const top = list.filter(s => s.score >= 7).sort((a, b) => b.score - a.score || !!a.technique.basedOn - !!b.technique.basedOn)[0]; // a copy shares its cups, so the original wins the tie
  if (top) return { technique: top.technique, own: true, why: `your ${top.cups} cups with it on similar coffees averaged ${top.score.toFixed(1)}` };
  const free = list.filter(s => s.score === null);
  for (const r of FIT_RULES) {
    const s = matches(r, bag) && free.find(x => x.technique.id === r.technique);
    if (s) return { technique: s.technique, own: false, why: r.why };
  }
  const any = free[0] || list.sort((a, b) => b.score - a.score)[0];
  return any ? { technique: any.technique, own: false, why: any.score === null ? 'you have not tried it on a coffee like this' : 'it scored best of the others' } : null;
}

/** A copy with one difference, or null when nothing fits. The original is never changed. */
export function adjustedCopy(technique, bag, settings) {
  const r = ADJUST_RULES.find(x => matches(x, bag));
  if (!r) return null;
  const [lo, hi] = r.lever === 'grind' ? settings.grindLimits : [TEMP_MIN, TEMP_MAX];
  const move = v => Math.round(Math.min(hi, Math.max(lo, v + r.by)) * 10) / 10;
  const k = roastKey(bag.roast), from = technique.start[k][r.lever], to = move(from);
  if (from === to) return null;
  const copy = structuredClone(technique);
  for (const s of Object.values(copy.start)) s[r.lever] = move(s[r.lever]);
  Object.assign(copy, { id: null, basedOn: technique.id, name: `${technique.name}, ${r.tag}`, short: `${technique.short || technique.name}, ${r.tag}`, active: true });
  delete copy.updatedAt;
  return { technique: copy, lever: r.lever, from, to, why: r.why };
}

/** A bag keeps its last technique. A new one starts with the recommended one, the same as in "Find a better fit". */
export function firstTechnique(bag, { techniques, bags, brews, settings }) {
  const on = techniques.filter(usable), find = id => on.find(t => t.id === id);
  const l = brews.filter(b => !b.deleted), mine = l.filter(b => b.bagId === bag.id).sort(byDate).at(-1);
  if (find(bag.techniqueId)) return find(bag.techniqueId);
  if (mine && find(mine.techniqueId)) return find(mine.techniqueId);
  if (bag.startFrom && find(bag.startFrom.techniqueId)) return find(bag.startFrom.techniqueId);
  return bestFit({ bag, techniques, bags, brews, settings })?.technique || null;
}

export function scalePours(pours, water = WATER) {
  const total = pours.at(-1).to;
  return pours.map((p, i) => ({ ...p, to: i === pours.length - 1 ? water : Math.round((p.to * water) / total / 5) * 5 }));
}

/** Turns a recipe read from a page into a technique for my dose and water. Nothing is saved here. */
export function fromRecipe(r) {
  const grind = GRIND_WORDS[r.grind], temp = r.temp && Math.min(TEMP_MAX, Math.max(TEMP_MIN, r.temp));
  const base = { light: 93, medium: 92, dark: 90 }, start = Object.fromEntries(Object.entries(base).map(([k, t]) => [k, { grind: grind || GRIND_WORDS['medium-coarse'], temp: temp || t }]));
  const notes = [r.notes, r.author && `By ${r.author}.`, (r.water !== WATER || (r.coffee && r.coffee !== DOSE)) && `The recipe uses ${r.coffee ? r.coffee + ' g coffee and ' : ''}${r.water} g water, set to ${DOSE} g and ${WATER} g here.`,
    r.temp && temp !== r.temp && `The recipe says ${r.temp} °C.`, grind ? `It says ${r.grind} grind. The number is my guess for this grinder.` : 'It gives no grind size, so the number is a guess.', !temp && 'It gives no temperature.'];
  return { name: r.name, link: r.url || '', notes: notes.filter(Boolean).join(' '), done: r.finish || '', active: true, basedOn: null, pours: scalePours(r.pours), start };
}

const time = t => { const m = /^(\d{1,2}):([0-5]\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
/** Returns a list of problems in plain words. Empty means fine. */
export function checkTechnique(t, settings) {
  const bad = [], [lo, hi] = settings.grindLimits;
  if (!(t.name || '').trim()) bad.push('Give it a name.');
  if (!t.pours?.length) return [...bad, 'Add at least one pour.'];
  if (t.pours.some(p => time(p.time) === null)) bad.push('Write each time like 0:45.');
  else if (t.pours.some((p, i) => i && time(p.time) <= time(t.pours[i - 1].time))) bad.push('Each pour must start later than the one before.');
  if (t.pours.some((p, i) => !(p.to > (i ? t.pours[i - 1].to : 0)))) bad.push('Each weight must be higher than the one before. Weights are what the scale shows in total.');
  else if (t.pours.at(-1).to !== WATER) bad.push(`The last pour must end at ${WATER} g.`);
  for (const s of Object.values(t.start)) {
    if (!(s.temp >= TEMP_MIN && s.temp <= TEMP_MAX)) { bad.push(`Temperature must be ${TEMP_MIN} to ${TEMP_MAX} °C.`); break; }
    if (!(s.grind >= lo && s.grind <= hi)) { bad.push(`Grind must be ${lo.toFixed(1)} to ${hi.toFixed(1)}, the limits in My gear.`); break; }
  }
  return bad;
}
