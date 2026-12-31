// The learning rules. No screen code. Rule numbers follow section 5 of the brief.
import { TEMP_MIN, TEMP_MAX } from './data/defaults.js';
import { predictStart } from './predict.js';

const r1 = n => Math.round(n * 10) / 10;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const same = (a, b) => a.grind === b.grind && a.temp === b.temp;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const roastKey = roast => (['light', 'medium', 'dark'].includes(roast) ? roast : 'medium');
export const rated = b => b.status === 'rated' && !b.deleted;
export const byDate = (a, b) => (a.brewedAt < b.brewedAt ? -1 : a.brewedAt > b.brewedAt ? 1 : 0);
export const best = list => list.reduce((m, b) => (!m || b.score >= m.score ? b : m), null); // newest of equals

// Said when a suggestion moves further outside the range I normally use.
function unusual(from, to, [lo, hi]) {
  return (to > hi && to > from) || (to < lo && to < from) ? ` ${to.toFixed(1)} is outside your usual ${lo.toFixed(1)} to ${hi.toFixed(1)}, but your last cup points there.` : '';
}

// A copy with the same pours is the same way of brewing: only the start differs, so they share their cups. Once its pours change, it stands alone.
const pours = t => JSON.stringify(t.pours.map(p => [p.time, p.to]));
export const root = t => t.basedOn || t.id;
export const madeWith = cup => ({ ...cup.technique, id: cup.techniqueId }); // as it was when I brewed
export const sameWay = (a, b) => a.id === b.id || (root(a) === root(b) && !!a.pours && !!b.pours && pours(a) === pours(b));

const levers = (a, b) => ['grind', 'temp'].filter(l => a[l] !== b[l]);
const show = (lever, v) => (lever === 'grind' ? v.toFixed(1) : `${v} °C`);

export function dayName(iso, now = new Date()) {
  const d = new Date(iso), mid = x => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const days = Math.round((mid(now) - mid(d)) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return 'on ' + d.toLocaleDateString('en-GB', days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' });
}

const secs = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
// Slow or fast against the technique's own finish time. Only ever used in the reason.
function finishNote(brew, technique, tastes) {
  const t = secs(brew.finishTime), range = (technique.done || '').match(/\d{1,2}:\d{2}/g);
  if (t === null || !range) return '';
  if (t > secs(range.at(-1)) + 15 && tastes.includes('bitter')) return `, and it drained slowly at ${brew.finishTime}`;
  if (t < secs(range[0]) - 15 && (tastes.includes('sour') || tastes.includes('weak'))) return `, and it drained fast at ${brew.finishTime}`;
  return '';
}

function changeTitle(lever, from, to) {
  if (lever === 'grind') return `${plural(Math.round(Math.abs(to - from) * 10), 'click')} ${to < from ? 'finer' : 'coarser'}`;
  return `${Math.abs(to - from)} °C ${to > from ? 'hotter' : 'cooler'}`;
}

// Settings that were followed by a worse cup when one lever moved: that lever is used up from there.
function usedUp(history, base) {
  const used = new Set();
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1], b = history[i], l = levers(a, b);
    if (a.paper === b.paper && l.length === 1 && b.score <= a.score - 1 && same(a, base)) used.add(l[0]);
  }
  return used;
}

export function startSettings(technique, bag, settings) {
  const s = technique.start[roastKey(bag.roast)], [lo, hi] = settings.grindLimits;
  return { grind: r1(clamp(s.grind, lo, hi)), temp: clamp(s.temp, TEMP_MIN, TEMP_MAX) };
}

/** Returns { grind, temp, base, change, kind, title, reason, tip, offer }. `change` holds one lever, or null. */
export function suggest({ bag, technique, brews, bags = [], settings, now = new Date() }) {
  const gear = settings.gear, [lo, hi] = settings.grindLimits;
  const ofBag = brews.filter(b => rated(b) && b.bagId === bag.id).sort(byDate);
  const h = ofBag.filter(b => sameWay(technique, madeWith(b)) && b.grinder === gear.grinder && b.dripper === gear.dripper);
  const n = ofBag.length, seen = bag.offer;
  const offer = n >= 3 && !ofBag.some(b => b.score >= 8) &&
    (!seen || n >= seen.count + 3 || (n === seen.count && !seen.dismissed));
  const out = (o, s) => ({ grind: s.grind, temp: s.temp, base: null, change: null, tip: '', offer, ...o });

  // 1. No brews yet
  if (!h.length) {
    const f = bag.startFrom;
    if (f && f.techniqueId === technique.id && f.grinder === gear.grinder && f.dripper === gear.dripper)
      return out({ kind: 'start', title: 'Your best recipe from last time', reason: `The last bag of this coffee got ${f.score} out of 10 with it.` }, f);
    const p = predictStart({ bag, technique, bags, brews, settings, now }), [a, z] = settings.grindRange;
    if (p) return out({ kind: 'start', title: p.title, reason: p.reason + (p.grind < a || p.grind > z ? ` ${p.grind.toFixed(1)} is outside your usual ${a.toFixed(1)} to ${z.toFixed(1)}.` : '') }, p);
    const known = ['light', 'medium', 'dark'].includes(bag.roast);
    const reason = known ? `Starting settings for a ${bag.roast} roast. Early guess.` : 'The roast is not known, so this starts from a medium roast. Early guess.';
    return out({ kind: 'start', title: `First cup with ${technique.short || technique.name}`, reason }, startSettings(technique, bag, settings));
  }

  const last = h.at(-1), base = { grind: last.grind, temp: last.temp }, top = best(h);
  const latest = ofBag.at(-1).id;
  const newPaper = last.paper !== gear.paper;
  const paperNote = newPaper ? ` The paper is now ${gear.paper}, so nothing else changes.` : '';
  const stay = (title, reason, o = {}) => out({ kind: 'same', title, reason, base, ...o }, base);
  const move = (to, title, reason) => {
    const lever = levers(base, to)[0];
    const kept = (bag.kept || []).some(k => k.techniqueId === root(technique) && k.grind === to.grind && k.temp === to.temp && k.after === latest);
    if (kept) return stay(`Keeping ${show(lever, base[lever])}`, 'This change will not come up again before you rate another cup.', { kind: 'kept', declined: { lever, from: base[lever], to: to[lever] } });
    return out({ kind: 'change', title, reason, base, change: { lever, from: base[lever], to: to[lever] } }, to);
  };

  // 2. A cup with 8 or more: repeat the best one exactly
  if (top.score >= 8) {
    const to = { grind: top.grind, temp: top.temp }, d = levers(base, to);
    const reason = `This recipe got ${top.score} out of 10 ${dayName(top.brewedAt, now)}.`;
    if (!d.length) return stay('Same as last time', reason + paperNote);
    if (newPaper) return stay('Same as last time', `The paper is now ${gear.paper}, so nothing else changes on this cup.`);
    if (d.length > 1) return out({ kind: 'best', title: 'Your best recipe', reason, base }, to);
    return move(to, `One change today: back to ${show(d[0], to[d[0]])}`, reason);
  }

  // New paper: never change anything else on that cup
  if (newPaper) return stay('Same as last time', `The paper is now ${gear.paper}. Nothing else changes on this cup, so you can taste the difference.`);

  // 3. The last change made it worse: go back
  const prev = h.at(-2);
  if (prev && prev.paper === last.paper && last.score <= prev.score - 1) {
    const d = levers(prev, last), topAt = s => Math.max(...h.filter(b => same(b, s)).map(b => b.score));
    if (d.length === 1 && topAt(prev) > topAt(last)) {
      const l = d[0];
      return move({ grind: prev.grind, temp: prev.temp }, `One change today: back to ${show(l, prev[l])}`,
        `${show(l, last[l])} got ${last.score} out of 10, after ${prev.score} with ${show(l, prev[l])}. Everything else stays the same.`);
    }
  }

  const t = last.tastes || [], has = x => t.includes(x);
  const finer = has('sour') || has('weak'), coarser = has('bitter') || has('strong');
  const used = usedUp(h, base);
  const stuck = why => stay('Same as last time', `${why} There is nothing left to change with this technique.`);
  const heat = (dir, why) => {
    const temp = clamp(last.temp + dir, TEMP_MIN, TEMP_MAX);
    if (temp === last.temp || used.has('temp')) return null;
    return move({ grind: last.grind, temp }, `One change today: ${changeTitle('temp', last.temp, temp)}`, why);
  };

  // 8. Opposite tastes
  if (finer && coarser) return stay('Same as last time', `The last cup was ${t.join(' and ')}, which usually comes from uneven pouring.`, { tip: 'Pour more gently and evenly, and keep the stream low.' });

  // 4 to 7. One taste
  if (finer || coarser) {
    const word = finer ? (has('sour') ? 'sour' : 'weak') : has('bitter') ? 'bitter' : 'strong';
    const step = { sour: -0.2, weak: -0.1, bitter: 0.2, strong: 0.1 }[word];
    const cup = whole => `${last.grind.toFixed(1)}${whole ? ` at ${last.temp} °C` : ''} was ${last.score >= 7 ? 'a little ' : ''}${word} ${dayName(last.brewedAt, now)}, ${last.score} out of 10${finishNote(last, technique, t)}.`;
    const grind = r1(clamp(last.grind + step, lo, hi));
    const wrongWay = Math.sign(r1(grind - last.grind)) !== Math.sign(step); // at or beyond the limit
    if (!wrongWay && !used.has('grind')) return move({ grind, temp: last.temp }, `One change today: ${changeTitle('grind', last.grind, grind)}`, `${cup(false)}${unusual(last.grind, grind, settings.grindRange)} Everything else stays the same.`);
    const whyHeat = used.has('grind') ? 'Changing the grind made it worse, so try the temperature.' : 'The grind is at its limit, so try the temperature.';
    return heat(finer ? 1 : -1, `${cup(true)} ${whyHeat}`) || stuck(`${cup(true)} Grind and temperature are at their limit or already tried.`);
  }

  // 9. Balanced but under 8, or no taste chosen
  const plain = b => !(b.tastes || []).some(x => x !== 'balanced');
  if (prev && prev.paper === last.paper && same(prev, last) && plain(prev)) {
    const why = `Two cups with this recipe stayed under 8.`;
    return heat(roastKey(bag.roast) === 'light' ? 1 : -1, `${why} Everything else stays the same.`) || stuck(`${why} The temperature is at its limit or already tried.`);
  }
  return stay('Same as last time', `The last cup got ${last.score} out of 10. One more cup will show if that was the recipe or the day.`);
}
