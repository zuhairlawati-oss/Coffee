// Learning across coffees: where a new bag starts. No screen code.
import { TEMP_MIN, TEMP_MAX } from './data/defaults.js';
import { rated, best, roastKey, sameWay, madeWith } from './learn.js';
import { processKind, altitude } from './fit.js';

const RULE_FROM = 5, MODEL_FROM = 25, GOOD = 7;
const PULL = 4; // how strongly the model is held back towards "no effect"
const BETTER = 0.9; // its error must be at least 10% smaller, so luck does not switch it on
const r1 = n => Math.round(n * 10) / 10;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;

/** My rated cups on other bags with this gear, each with its bag. */
function cupsWithBags({ bags, brews, settings }) {
  const byId = new Map(bags.filter(b => !b.deleted).map(b => [b.id, b]));
  return brews.filter(b => rated(b) && byId.has(b.bagId) && b.grinder === settings.gear.grinder && b.dripper === settings.gear.dripper).map(cup => ({ cup, bag: byId.get(cup.bagId) }));
}
const sameRoast = (a, b) => roastKey(a.roast) === roastKey(b.roast);
const alike = (a, b) => sameRoast(a, b) && processKind(a.process) && processKind(a.process) === processKind(b.process);

const names = l => (l.length > 3 ? `${l.slice(0, 2).join(', ')} and ${l.length - 2} more` : l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);

function simpleRule(bag, technique, all) {
  const mine = all.filter(x => sameWay(technique, madeWith(x.cup)));
  for (const [like, what] of [[alike, 'the same roast and process'], [sameRoast, 'the same roast']]) {
    const top = [...new Set(mine.filter(x => like(bag, x.bag)).map(x => x.bag))].map(b => ({ b, cup: best(mine.filter(x => x.bag === b).map(x => x.cup)) })).filter(x => x.cup.score >= GOOD);
    if (!top.length) continue;
    const sum = top.reduce((a, x) => a + x.cup.score, 0), avg = k => top.reduce((a, x) => a + x.cup[k] * x.cup.score, 0) / sum;
    return { grind: avg('grind'), temp: avg('temp'), title: 'From your best cups', reason: `Based on ${names(top.map(x => x.b.name))}, ${what}.${top.length < 3 ? ' Early guess.' : ''}` };
  }
  return null;
}

// ---- The small model: ridge regression, scores from settings and coffee ----
const ROASTS = ['light', 'dark'], PROCESSES = ['natural', 'honey', 'anaerobic'];
function features(x, techniques, papers) {
  const { cup, bag } = x, g = (cup.grind - 6.6) / 0.5, t = (cup.temp - 92) / 3, k = roastKey(bag.roast), p = processKind(bag.process);
  const days = bag.roastDate ? (Date.parse(cup.brewedAt) - Date.parse(bag.roastDate)) / 864e5 : NaN;
  return [g, t, g * g, t * t, ...ROASTS.flatMap(r => (k === r ? [1, g, t] : [0, 0, 0])), ...PROCESSES.map(r => +(p === r)),
    ...techniques.slice(1).flatMap(w => (sameWay(w, madeWith(cup)) ? [1, g] : [0, 0])), ...papers.slice(1).map(n => +(cup.paper === n)),
    ((altitude(bag.altitude) || 1700) - 1700) / 300, (Number.isFinite(days) ? clamp(days, 0, 60) - 20 : 0) / 15];
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((s, v, k) => s + v * x[i + 1 + k], 0)) / M[i][i];
  return x;
}
function train(X, y) {
  const n = X[0].length, mid = X[0].map((_, j) => mean(X.map(r => r[j]))), my = mean(y);
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => X.reduce((s, r) => s + (r[i] - mid[i]) * (r[j] - mid[j]), 0) + (i === j ? PULL : 0)));
  const w = solve(A, X[0].map((_, i) => X.reduce((s, r, k) => s + (r[i] - mid[i]) * (y[k] - my), 0)));
  return f => my + f.reduce((s, v, i) => s + (v - mid[i]) * w[i], 0);
}
// What the simple rule would expect: my average on similar coffees.
function expected(x, others) {
  const t = others.filter(o => sameWay(madeWith(o.cup), madeWith(x.cup)));
  const l = [t.filter(o => alike(x.bag, o.bag)), t.filter(o => sameRoast(x.bag, o.bag)), t, others].find(l => l.length);
  return mean(l.map(o => o.cup.score));
}

/** A function that predicts a score, or null unless it beats the simple rule and my plain average on coffees it has not seen. */
export function modelFor(o) {
  const all = cupsWithBags(o), ids = [...new Set(all.map(x => x.bag.id))];
  if (all.length < MODEL_FROM || ids.length < 4) return null;
  const techniques = all.map(x => madeWith(x.cup)).filter((w, i, l) => l.findIndex(o => sameWay(o, w)) === i), papers = [...new Set(all.map(x => x.cup.paper))];
  const f = x => features(x, techniques, papers), err = { model: 0, rule: 0, average: 0 };
  for (const id of ids) {
    const others = all.filter(x => x.bag.id !== id), say = train(others.map(f), others.map(x => x.cup.score)), avg = mean(others.map(x => x.cup.score));
    for (const x of all.filter(x => x.bag.id === id)) {
      const s = x.cup.score;
      err.model += (say(f(x)) - s) ** 2; err.rule += (expected(x, others) - s) ** 2; err.average += (avg - s) ** 2;
    }
  }
  if (!(Math.sqrt(err.model) < BETTER * Math.sqrt(Math.min(err.rule, err.average)))) return null;
  const say = train(all.map(f), all.map(x => x.cup.score));
  return { cups: all.length, all, predict: x => say(f(x)) };
}

/** Where a new bag starts with this technique: { grind, temp, title, reason }, or null for the normal starting settings. */
export function predictStart({ bag, technique, bags, brews, settings, now }) {
  const all = cupsWithBags({ bags, brews, settings }).filter(x => x.bag.id !== bag.id), [lo, hi] = settings.grindLimits;
  if (all.length < RULE_FROM) return null;
  const tidy = s => ({ ...s, grind: r1(clamp(s.grind, lo, hi)), temp: Math.round(clamp(s.temp, TEMP_MIN, TEMP_MAX)) });
  const tried = all.filter(x => sameWay(technique, madeWith(x.cup))), m = tried.length >= RULE_FROM && modelFor({ bags, brews, settings });
  if (m) {
    let top = null; // only settings within 1 click and 1 °C of a cup I have made with this technique
    for (const s of new Map(tried.flatMap(x => [-0.1, 0, 0.1].flatMap(g => [-1, 0, 1].map(t => tidy({ grind: x.cup.grind + g, temp: x.cup.temp + t })))).map(s => [`${s.grind}/${s.temp}`, s])).values()) {
      const score = m.predict({ bag, cup: { ...s, techniqueId: technique.id, technique, paper: settings.gear.paper, brewedAt: now.toISOString() } });
      if (!top || score > top.score) top = { ...s, score };
    }
    return { grind: top.grind, temp: top.temp, title: 'From all your cups', reason: `The pattern in your ${m.cups} rated cups points here for this coffee.${m.cups < 50 ? ' Early guess.' : ''}` };
  }
  const s = simpleRule(bag, technique, all);
  return s && tidy(s);
}
