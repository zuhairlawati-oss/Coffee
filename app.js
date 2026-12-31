// The screens. Rules are in learn.js and fit.js, saving is in store.js.
import { DOSE, WATER } from './data/defaults.js';
import { suggest, best, rated, byDate, dayName, root, sameWay, madeWith } from './learn.js';
import { bestFit, adjustedCopy, fromRecipe, firstTechnique, scalePours, checkTechnique } from './fit.js';
import { state, open, put, remove, saveSettings, saveBag, removeBag, loadBackup, localPhoto, saveDrive, hooks, newId } from './store.js';
import { LINK, call, slow, sync, pending, sendPhoto, getPhoto } from './sync.js';
import { buildBackup, readBackup } from './backup.js';
import { PICTURES, pic, theme, pictureFor, small, hero } from './art.js';

const BREW_MS = 4 * 60 * 1000; // while I am still pouring, coming back shows the recipe, not the rating
const $ = s => document.querySelector(s), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const live = l => l.filter(x => !x.deleted);
const get = (kind, id) => state[kind].find(x => x.id === id);
const cap = s => s && s[0].toUpperCase() + s.slice(1);
const num = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const daysSince = date => { const p = date.split('-').map(Number), n = new Date(); return Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(p[0], p[1] - 1, p[2])) / 864e5); };
const daysText = b => (b.roastDate ? `${daysSince(b.roastDate)} day${daysSince(b.roastDate) === 1 ? '' : 's'}` : '');
const when = iso => { const d = new Date(iso); return `${dayName(iso).replace(/^on /, '')}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const stampText = iso => (iso ? `Backup: ${when(iso)}` : 'No backup yet');
const online = () => !!state.drive?.on;

const waiting = () => live(state.brews).filter(b => b.status === 'waiting' && live(state.bags).some(x => x.id === b.bagId)).sort(byDate).at(-1);
const cupsOf = bag => state.brews.filter(b => b.bagId === bag.id && rated(b)).sort(byDate);
const techniques = () => live(state.techniques).sort((a, b) => (a.order || 0) - (b.order || 0));
const usable = () => techniques().filter(t => t.active);
const country = b => (b.origin || '').split(',')[0].trim();
const nick = b => { const w = b.name.split(' ')[0]; return w.length > 3 ? w : b.name; };

const ui = { screen: 'home', id: null, draft: null };
let urls = [];
const photoUrl = p => { const u = URL.createObjectURL(new Blob([p.data], { type: p.type })); urls.push(u); return u; };

const back = (label, to = 'home', id = '', white = false) => `<button class="round ${white ? 'white' : ''}" data-do="go" data-to="${to}" data-id="${id}" aria-label="${label}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 4 6.5 10l6 6"/></svg></button>`;
const head = (title, ...b) => `<div class="head">${back(...b)}<h1 tabindex="-1">${esc(title)}</h1></div>`;
const field = (id, label, value, o = '', cls = '') => `<label class="field ${cls}" for="${id}">${label}<input class="in" id="${id}" value="${esc(value)}" autocomplete="off" ${o}></label>`;
const select = (id, label, value, opts, cls = '') => `<label class="field ${cls}" for="${id}">${label}<select class="in" id="${id}">${opts.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

const screens = {
  home() {
    const bags = live(state.bags).filter(b => b.status === 'open').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const done = live(state.bags).filter(b => b.status === 'finished').length, w = waiting(), wb = w && get('bags', w.bagId);
    return `<div class="screen home"><h1 tabindex="-1">My coffees</h1>
      ${w ? `<button class="waiting" data-do="go" data-to="rate" data-id="${w.id}"><span><b>How was your ${esc(nick(wb))}?</b><span>${esc(w.technique.short)}, grind ${w.grind.toFixed(1)}, brewed ${dayName(w.brewedAt)}</span></span><em>Rate it</em></button>` : ''}
      <div class="cards">${bags.map(card).join('')}</div>
      ${bags.length ? '' : '<p class="empty">No open coffees yet. Add a bag to get your first recipe.</p>'}
      ${done ? `<button class="link" style="margin-top:8px" data-do="go" data-to="archive">Finished bags (${done})</button>` : ''}
      <div class="foot stick two"><button class="big" data-do="go" data-to="label">Scan a new bag</button><button class="big light" data-do="go" data-to="gear">My gear</button></div></div>`;
  },

  archive() {
    const l = live(state.bags).filter(b => b.status === 'finished').sort((a, b) => ((a.finishedAt || '') < (b.finishedAt || '') ? 1 : -1));
    return `<div class="screen">${head('Finished bags', 'Back to my coffees')}<div class="cards">${l.map(card).join('') || '<p class="empty">No finished bags.</p>'}</div></div>`;
  },

  finished(id) {
    const b = get('bags', id), l = cupsOf(b), top = best(l);
    const facts = [['Roaster', b.roaster], ['Origin', b.origin], ['Region', b.region], ['Process', b.process], ['Variety', b.variety], ['Altitude', b.altitude], ['Roast', cap(b.roast)], ['Tastes of', b.tastes], ['Finished', b.finishedAt && cap(dayName(b.finishedAt).replace(/^on /, ''))]].filter(f => f[1]);
    return `<div class="screen">${head(b.name, 'Back to finished bags', 'archive')}
      <div class="box" style="margin-top:16px;color:var(--plum);background:${pic(b.picture).bg}"><h2>${top ? `Best cup ${top.score} / 10` : 'No rated cups'}</h2>${top ? `<p>${esc(top.technique.name)}, grind ${top.grind.toFixed(1)}, ${top.temp} °C, ${esc(top.paper)}. ${l.length} cup${l.length === 1 ? '' : 's'} rated.</p>` : ''}</div>
      <div class="rows" style="margin-top:16px">${facts.map(f => `<div class="row"><span>${f[0]}</span><b>${esc(f[1])}</b></div>`).join('')}</div>
      <div class="foot"><button class="big" data-do="again" data-id="${id}">Bought it again</button>
      <div class="links"><button class="link" data-do="reopen" data-id="${id}">Open this bag again</button><button class="link" data-do="askDelete" data-id="${id}">Delete</button></div></div></div>`;
  },

  label() {
    const d = ui.draft, f = d.bag;
    const slot = side => { const p = d.photos[side]; return `<div class="slot ${side} ${p ? 'full' : ''}" id="slot-${side}" ${p ? `style="background-image:url(${photoUrl(p)})"` : ''}><span>${side === 'front' ? 'Front of bag' : 'Back of bag'}</span><input type="file" accept="image/*" data-photo="${side}" aria-label="Photo, ${side} of bag"><button type="button" data-do="dropPhoto" data-side="${side}" aria-label="Remove ${side} photo" ${p ? '' : 'hidden'}>×</button></div>`; };
    return `<div class="screen">${head(f.id ? 'Edit this coffee' : 'Check the label', 'Back', f.id ? 'recipe' : f.boughtFrom ? 'finished' : 'home', f.id || f.boughtFrom || '')}
      <div class="photos">${slot('front')}${slot('back')}</div>
      <div id="read" ${Object.keys(d.photos).length ? '' : 'hidden'}>${!online() ? '<p class="hint">To read labels from photos, connect Google Drive in My gear. You can also type the details below.</p>' : state.drive.reading ? '<button class="big light" data-do="scan">Read the label</button>' : '<p class="hint">To read labels, add a Gemini key to your script, then test the connection in My gear.</p>'}</div>
      <div class="fields">
        ${field('name', 'Coffee', f.name, 'maxlength="80"')}${field('roaster', 'Roaster', f.roaster, 'maxlength="80"')}
        ${field('origin', 'Origin', f.origin, 'maxlength="80"')}${field('process', 'Process', f.process, 'maxlength="60" list="processes"')}
        ${select('roast', 'Roast', f.roast, [['', 'Not known'], ['light', 'Light'], ['medium', 'Medium'], ['dark', 'Dark']])}${field('altitude', 'Altitude', f.altitude, 'maxlength="30"')}
        ${field('tastes', 'Tastes of', f.tastes, 'maxlength="160"', 'wide')}</div>
      <datalist id="processes"><option>Washed<option>Natural<option>Honey<option>Pulped natural<option>Anaerobic natural<option>Anaerobic washed</datalist>
      <div class="datebox"><label for="roastDate">${f.roastDate ? 'Roast date' : 'Roast date not found. Please add it.'}</label><input class="in" id="roastDate" type="date" max="${today()}" value="${esc(f.roastDate)}"></div>
      <details><summary>More details</summary><div class="fields">${field('region', 'Region', f.region, 'maxlength="80"')}${field('variety', 'Variety', f.variety, 'maxlength="80"')}
        ${select('picture', 'Picture', f.pictureChosen ? f.picture : '', [['', 'From the tastes'], ...Object.entries(PICTURES).map(([k, p]) => [k, p.label])], 'wide')}</div>
        ${f.id ? `<button class="link" data-do="askDelete" data-id="${f.id}">Delete this coffee and its cups</button>` : ''}</details>
      <p class="err" id="err" role="alert" hidden></p>
      <div class="foot stick"><button class="big" data-do="saveLabel">${f.id ? 'Save' : 'Save and see recipe'}</button></div></div>`;
  },

  recipe(id) {
    const bag = get('bags', id), w = waiting(), mine = w && w.bagId === id ? w : null;
    const techs = usable(), t = mine ? mine.technique : firstTechnique(bag, state);
    const line = [country(bag), bag.roast && `${bag.roast} roast`].filter(Boolean).join(', ');
    const top = best(cupsOf(bag));
    const longest = Math.max(...bag.name.split(/\s+/).map(x => x.length)), size = Math.max(24, Math.min(44, Math.floor(352 / Math.max(8, longest)), bag.name.length > 34 ? 26 : bag.name.length > 20 ? 32 : 44));
    const heroHtml = `<div class="hero" style="background:${pic(bag.picture).bg}">${hero(bag.picture)}${back('Back to my coffees', 'home', '', true)}
      <div class="t"><h1 tabindex="-1" style="font-size:${size}px">${esc(bag.name)}</h1><p>${esc([cap(line), bag.tastes].filter(Boolean).map(x => x.replace(/\.$/, '') + '.').join(' '))}</p>${bag.roastDate ? `<p>${daysText(bag)} since roast</p>` : ''}</div></div>`;
    if (!t) return `<div class="recipe">${heroHtml}<div class="body"><div class="box"><h2>No technique is switched on</h2><p>Switch one on in My gear to get a recipe.</p></div><button class="big" data-do="go" data-to="gear">My gear</button></div></div>`;
    const s = mine || suggest({ bag, technique: t, bags: state.bags, brews: state.brews, settings: state.settings });
    const chips = mine ? [mine.technique, ...techs.filter(x => x.id !== t.id)] : techs;
    const steps = `<ul class="steps">${t.pours.map(p => `<li><b>${esc(p.time)}</b><span>To ${p.to} g. ${esc(p.note)}</span></li>`).join('')}</ul><p>${t.done ? `Finished at ${esc(t.done)}. ` : ''}${esc(t.notes)}</p>${/^https?:\/\//i.test(t.link || '') ? `<a class="link" style="display:inline-flex;align-items:center;color:inherit" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">Open the recipe link</a>` : ''}`;
    const n = t.pours.length, ramp = ['var(--peach)', 'var(--mid)', 'var(--full)'];
    const cols = n === 3 ? '1fr 1.2fr 1.4fr' : n === 2 ? '1fr 1.6fr' : n === 1 ? '1fr' : 'repeat(3, minmax(0, 1fr))';
    const pours = `<div class="pours" style="grid-template-columns:${cols}">${t.pours.map((p, i) => `<div style="background:${ramp[n === 1 ? 2 : Math.round((i / (n - 1)) * 2)]}"><b>${esc(p.time)}</b>to ${p.to} g</div>`).join('')}</div>`;
    const other = !mine && s.offer && offerFor(bag, t);
    const box = mine ? `<div class="box"><h2>How to pour</h2>${steps}</div>` : `<div class="box"><h2>${esc(s.title)}</h2><p>${esc(s.reason)}</p>${s.tip ? `<p class="tip">${esc(s.tip)}</p>` : ''}
      ${s.change ? `<button class="link" data-do="keep">Keep ${s.change.lever === 'grind' ? s.change.from.toFixed(1) : s.change.from + ' °C'} instead</button>` : ''}${s.kind === 'kept' ? '<button class="link" data-do="unkeep">Use the suggestion</button>' : ''}</div>`;
    const past = cupsOf(bag).reverse();
    return `<div class="recipe">${heroHtml}<div class="body"><div class="main">
      <div class="chips" role="group" aria-label="Technique">${chips.map(x => `<button class="chip ${x.id === t.id ? 'on' : ''}" aria-pressed="${x.id === t.id}" data-do="technique" data-id="${esc(x.id)}" ${mine ? 'disabled' : ''}>${esc(x.short)}</button>`).join('')}</div>
      <div class="nums"><div><b>${DOSE}</b>g coffee</div><div><b>${WATER}</b>g water</div><div><b>${s.temp}</b>°C</div><div class="g"><b>${s.grind.toFixed(1)}</b>${esc((mine ? mine.grinder : state.settings.gear.grinder).split(' ').at(-1))} grind</div></div>
      ${box}
      ${mine ? '' : pours}
      ${other ? `<div class="box"><h2>Try another technique?</h2><p>${cupsOf(bag).length} cups and none at 8 yet. ${esc(other.technique.short)} may work better: ${esc(other.why)}.</p><button class="link" data-do="tryOther" data-id="${esc(other.technique.id)}">Try ${esc(other.technique.short)}</button><button class="link" data-do="notNow">Not now</button></div>` : ''}
      <div class="last">${mine ? `<span>Paper: ${esc(mine.paper)}</span>` : `<button data-do="paper">Paper: ${esc(state.settings.gear.paper)}</button>`}<b>${top ? `Best so far ${top.score} / 10` : 'Not rated yet'}</b></div>
      ${mine ? `<div class="stick"><button class="big" data-do="go" data-to="rate" data-id="${mine.id}">Rate this cup</button></div>` : '<div class="stick"><button class="big" data-do="brew">Brew this</button></div>'}</div>
      <div class="more">${mine ? '<button class="link" data-do="notBrewed">I didn\'t brew it</button>' : `<div class="box"><h2>How to pour</h2>${steps}</div>
        ${past.length ? `<section><h2>Cups so far</h2><div class="rows">${past.map(b => `<button class="row" data-do="go" data-to="rate" data-id="${b.id}"><span>${cap(dayName(b.brewedAt).replace(/^on /, ''))}<small>${esc(b.technique.short)}, ${b.grind.toFixed(1)}, ${b.temp} °C</small></span><b>${b.score} / 10</b></button>`).join('')}</div></section>` : ''}
        <section><h2>This coffee</h2><div class="rows"><button class="row" data-do="fit"><span>Find a better fit</span><b>›</b></button><button class="row" data-do="go" data-to="label" data-id="${id}"><span>Edit the details</span><b>›</b></button><button class="row" data-do="askFinish"><span>The bag is finished</span><b>›</b></button></div></section>`}</div></div></div>`;
  },

  rate(id) {
    const b = get('brews', id), d = ui.draft, bag = get('bags', b.bagId), was = b.status === 'rated';
    const tastes = ['balanced', 'sour', 'bitter', 'weak', 'strong'];
    return `<div class="screen rate"><div class="head">${back(was ? 'Back to the recipe' : 'Rate it later', was ? 'recipe' : 'home', was ? bag.id : '', true)}<span>${esc(bag.name)}, ${esc(b.technique.short.toLowerCase())}, ${b.grind.toFixed(1)}</span></div>
      <h1 tabindex="-1">How was it?</h1>
      <div class="scores" role="group" aria-label="Score">${Array.from({ length: 10 }, (_, i) => `<button data-do="score" data-v="${i + 1}" aria-pressed="${d.score === i + 1}">${i + 1}</button>`).join('')}</div>
      <h2>It tasted</h2><div class="tastes" role="group" aria-label="Taste">${tastes.map(t => `<button data-do="taste" data-v="${t}" aria-pressed="${d.tastes.includes(t)}">${cap(t)}</button>`).join('')}</div>
      <label for="finishTime">Finish time on your scale<input class="time" id="finishTime" data-clock inputmode="numeric" autocomplete="off" maxlength="5" value="${esc(d.finishTime)}"></label>
      <label class="note" for="note">Note, if you want<input id="note" autocomplete="off" maxlength="300" value="${esc(d.note)}"></label>
      ${d.used ? `<div class="used"><div>Grind<span class="stepper"><button data-do="step" data-k="grind" data-v="-0.1" aria-label="Finer">−</button><output>${d.grind.toFixed(1)}</output><button data-do="step" data-k="grind" data-v="0.1" aria-label="Coarser">+</button></span></div>
        <div>Water<span class="stepper"><button data-do="step" data-k="temp" data-v="-1" aria-label="Cooler">−</button><output>${d.temp} °C</output><button data-do="step" data-k="temp" data-v="1" aria-label="Hotter">+</button></span></div>
        <label for="paper">Paper<input id="paper" autocomplete="off" maxlength="40" value="${esc(d.paper)}"></label></div>` : ''}
      <div class="links">${d.used ? '' : '<button class="link" data-do="used">I used something else</button>'}<button class="link" data-do="${was ? 'deleteCup' : 'notBrewed'}">${was ? 'Delete this cup' : 'I didn\'t brew it'}</button></div>
      <p class="say">${!d.score ? 'Tap a score to save.' : d.score >= 8 ? '8 or more: next time stays exactly the same.' : 'Under 8: next time may change one thing.'}</p>
      <div class="stick"><button class="big" data-do="saveRating" ${d.score ? '' : 'disabled'}>Save</button></div></div>`;
  },

  gear() {
    const g = state.settings.gear, [lo, hi] = state.settings.grindRange;
    const row = (k, l, v) => `<button class="row" data-do="editGear" data-k="${k}"><span>${l}</span><b>${esc(v)}</b></button>`;
    return `<div class="screen gear">${head('My gear', 'Back to my coffees')}
      <section><h2>Equipment</h2><div class="rows">${row('grinder', 'Grinder', `${g.grinder}, ${lo.toFixed(1)} to ${hi.toFixed(1)}`)}${row('dripper', 'Dripper', g.dripper)}${row('kettle', 'Kettle', g.kettle)}${row('paper', 'Paper in use', g.paper)}</div></section>
      <section><h2>Every cup</h2><div class="rows"><div class="row"><span>Coffee</span><b>${DOSE} g</b></div><div class="row"><span>Water</span><b>${WATER} g</b></div></div></section>
      <section><h2>Techniques</h2><div class="rows">${techniques().map(t => `<button class="row" data-do="go" data-to="technique" data-id="${esc(t.id)}"><span>${esc(t.name)}</span><b>${t.active ? 'In use' : 'Off'}</b></button>`).join('')}<button class="row" data-do="go" data-to="technique"><span>Add a technique</span><b>+</b></button></div></section>
      <div class="foot"><button class="savebar" data-do="go" data-to="drive">${savedText()}</button></div></div>`;
  },

  drive() {
    const v = state.drive || {}, d = ui.draft;
    return `<div class="screen form gear">${head('Saving', 'Back to my gear', 'gear')}
      <section><h2>Google Drive</h2><p class="hint" id="driveState">${driveText()}</p>
      <div class="fields">${field('dlink', 'Script link', d.link, 'type="url" inputmode="url" autocapitalize="off" placeholder="Ends in /exec" maxlength="300"', 'wide')}${field('dpin', 'PIN', d.pin, 'type="password" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="100"', 'wide')}</div>
      <p class="hint">Both stay on this phone only.</p><p class="err" id="err" role="alert" hidden></p>
      ${v.tested && !v.on ? '<button class="big" style="margin-top:14px" data-do="startDrive">Start saving to Drive</button>' : ''}<button class="big light" style="margin-top:14px;width:100%" data-do="testDrive">Test connection</button>
      ${v.on ? '<div class="links"><button class="link" data-do="syncNow">Save now</button><button class="link" data-do="askDisconnect">Disconnect</button></div>' : ''}</section>
      ${v.on ? '' : `<section><h2>Backup file</h2><div class="rows"><button class="row" data-do="backup"><span>Save or load a file</span><b>${stampText(state.settings.lastBackup)}</b></button></div></section>`}</div>`;
  },

  technique() {
    const t = ui.draft;
    return `<div class="screen form">${head(t.id ? 'Edit technique' : ui.forBag ? 'Check this recipe' : 'Add a technique', ui.forBag ? 'Back to the recipe' : 'Back to my gear', ui.forBag ? 'recipe' : 'gear', ui.forBag || '')}
      <div class="fields">${field('tname', 'Name', t.name, 'maxlength="40"', 'wide')}${field('tlink', 'Link to the recipe or video, if you have one', t.link, 'type="url" inputmode="url" placeholder="https://" maxlength="500"', 'wide')}</div>
      ${online() && state.drive.reading ? '<div class="links"><button class="link" data-do="readLink">Read this link</button><button class="link" data-do="pasteText">Paste a recipe text</button></div>' : '<p class="hint">The app can read links after you connect Google Drive in My gear. Until then, type the steps below.</p>'}
      <h2>Pours</h2><p class="hint">Weights are what the scale shows in total. If the recipe uses another amount of water, type its own weights, then tap Fit to ${WATER} g.</p>
      ${t.pours.map((p, i) => `<div class="pour">${field('pt' + i, 'Start', p.time, 'data-clock inputmode="numeric" maxlength="5"')}${field('pw' + i, 'Pour to, g', p.to, 'inputmode="numeric" maxlength="4"')}<span></span><button class="round" data-do="dropPour" data-v="${i}" aria-label="Remove pour ${i + 1}">×</button>${field('pn' + i, 'Note', p.note, 'maxlength="160"', 'n')}</div>`).join('')}
      <div class="links"><button class="link" data-do="addPour">Add a pour</button><button class="link" data-do="scale">Fit to ${WATER} g</button></div>
      ${field('tdone', 'Finished at, for example 2:15 to 2:45', t.done, 'maxlength="20"')}
      <h2>Starting settings</h2><p class="hint">Not sure? Keep these, the app adjusts from your ratings.</p>
      <div class="tri"><span></span><span>Grind</span><span>Water °C</span>${['light', 'medium', 'dark'].map(k => `<span>${cap(k)}</span><input class="in" id="g-${k}" aria-label="Grind, ${k} roast" inputmode="decimal" value="${esc(t.start[k].grind)}"><input class="in" id="c-${k}" aria-label="Temperature, ${k} roast" inputmode="numeric" value="${esc(t.start[k].temp)}">`).join('')}</div>
      <label class="field" style="margin-top:20px" for="tnotes">Notes<textarea class="in" id="tnotes" maxlength="600">${esc(t.notes)}</textarea></label>
      ${t.id ? `<div class="links"><button class="link" data-do="switch">${t.active ? 'Switch off' : 'Switch on'}</button><button class="link" data-do="askDropTechnique">Delete</button></div>` : ''}
      <p class="err" id="err" role="alert" hidden></p>
      <div class="foot stick"><button class="big" data-do="saveTechnique">Save</button></div></div>`;
  },
};

function savedText() {
  const v = state.drive;
  if (!v?.on) return `<b>Saved on this phone</b><span>${stampText(state.settings.lastBackup)}</span>`;
  if (v.error) return '<b>Not saved to Drive</b><span>See why</span>';
  return pending() ? '<b>Saved on this phone</b><span>Drive follows</span>' : `<b>Saved to your Google Drive</b><span>${v.last ? cap(when(v.last)) : ''}</span>`;
}
function driveText() {
  const v = state.drive;
  if (!v?.on) return v?.tested ? 'The connection works. Nothing is sent before you tap Start.' : 'Not connected. Everything is saved on this phone only.';
  if (v.error) return `Not saved to Drive. ${esc(v.error)}`;
  return (pending() ? 'Some changes are waiting. They are sent when there is internet.' : `Everything is in your Drive folder "Coffee app": coffees, cups, techniques, gear and photos. Last saved ${v.last ? when(v.last) : 'just now'}. You need no other backup.`) + (v.reading ? '' : ' Labels cannot be read yet, because the script has no Gemini key.');
}
// After saving or loading in the background. Never touches a screen where I am typing.
function refresh(news) {
  if (sheet.open) return;
  if (ui.screen === 'drive') { $('#driveState').innerHTML = driveText(); return; }
  if (ui.screen === 'gear') $('.savebar').innerHTML = savedText();
  if (!news || !['home', 'archive', 'gear', 'recipe', 'finished'].includes(ui.screen)) return;
  const b = ['recipe', 'finished'].includes(ui.screen) && get('bags', ui.id);
  if (b && (b.deleted || (b.status === 'finished') !== (ui.screen === 'finished'))) return go('home');
  stay();
}
const syncSoon = () => { clearTimeout(syncSoon.t); if (online()) syncSoon.t = setTimeout(() => sync().then(refresh), 1200); };
hooks.changed = syncSoon;

function card(b) {
  const top = best(cupsOf(b)), fin = b.status === 'finished';
  return `<button class="card" data-do="go" data-to="${fin ? 'finished' : 'recipe'}" data-id="${b.id}" style="background:${pic(b.picture).bg}"><span><b>${esc(b.name)}</b><span>${esc([country(b), b.roast].filter(Boolean).join(', ') || b.roaster || 'No details yet')}</span><span class="d">${[!fin && (daysText(b) || 'No roast date'), top ? `best ${top.score}` : 'not rated yet'].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase())}</span></span>${small(b.picture)}</button>`;
}

function offerFor(bag, t) {
  const tried = cupsOf(bag).map(madeWith), rest = usable().filter(x => !sameWay(x, t)), fresh = rest.filter(x => !tried.some(w => sameWay(x, w)));
  return bestFit({ bag, techniques: fresh.length ? fresh : rest, bags: state.bags, brews: state.brews, settings: state.settings });
}

// The bag whose colours this screen takes, if any.
const bagHere = () => get('bags', ui.screen === 'rate' ? get('brews', ui.id)?.bagId : ui.screen === 'technique' ? ui.forBag : ['recipe', 'finished', 'label'].includes(ui.screen) ? ui.id : null);

function render() {
  const old = urls; urls = [];
  app.innerHTML = screens[ui.screen](ui.id);
  old.forEach(u => URL.revokeObjectURL(u));
  const chip = $('.chip.on'), row = $('.chips');
  if (chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  const bag = bagHere(), look = theme(bag?.picture), root = document.documentElement.style; // on the whole page, because the pop-up is outside #app
  for (const [k, v] of Object.entries(look)) bag ? root.setProperty(k, v) : root.removeProperty(k);
  root.colorScheme = bag && pic(bag.picture).night ? 'dark' : '';
  document.body.style.background = ui.screen === 'rate' ? 'var(--rate)' : 'var(--page)';
  document.querySelector('meta[name=theme-color]').content = !bag ? '#ffffff' : look[{ rate: '--rate', recipe: '--bag' }[ui.screen] || '--page'];
}

const emptyBag = () => ({ name: '', roaster: '', origin: '', region: '', process: '', variety: '', altitude: '', roast: '', roastDate: '', tastes: '', picture: 'other', pictureChosen: false, photoIds: [] });
const emptyTechnique = () => ({ name: '', link: '', notes: '', done: '', active: true, basedOn: null, pours: [{ time: '0:00', to: 50, note: '' }, { time: '0:45', to: WATER, note: '' }],
  start: { light: { grind: 6.8, temp: 93 }, medium: { grind: 6.8, temp: 92 }, dark: { grind: 6.8, temp: 90 } } });

async function go(to, id = null, draft, forBag = null) {
  if (to === 'label') {
    const bag = structuredClone(draft || get('bags', id) || emptyBag()), photos = {};
    for (const p of await Promise.all((bag.photoIds || []).map(localPhoto))) if (p) photos[p.side] = p;
    ui.draft = { bag, photos, away: (bag.photoIds || []).filter(id => !Object.values(photos).some(p => p.id === id)) };
  } else if (to === 'technique') ui.draft = structuredClone(draft || get('techniques', id) || emptyTechnique());
  else if (to === 'drive') ui.draft = { link: state.drive?.url || '', pin: state.drive?.pin || '' };
  else if (to === 'rate') { const b = get('brews', id); ui.draft = { score: b.score || null, tastes: [...b.tastes], finishTime: b.finishTime, note: b.note, grind: b.grind, temp: b.temp, paper: b.paper, used: false }; }
  else ui.draft = null;
  if (to === 'recipe') await markOffer(get('bags', id));
  ui.screen = to; ui.id = id; ui.forBag = forBag;
  render(); scrollTo(0, 0); app.querySelector('h1')?.focus({ preventScroll: true });
  if (to === 'label') fetchAway(ui.draft);
}

// After a reinstall the photos are still in Drive: they appear when they arrive. Until then the bag keeps their ids.
function fetchAway(draft) {
  for (const id of [...draft.away]) getPhoto(id).then(p => {
    if (!p || ui.draft !== draft) return;
    draft.away = draft.away.filter(x => x !== id);
    if (!draft.photos[p.side]) { draft.photos[p.side] = p; setSlot(p.side); }
  });
}

// Remember when another technique was offered, so it comes at most once per 3 cups.
async function markOffer(bag) {
  const t = firstTechnique(bag, state), n = cupsOf(bag).length;
  if (waiting()?.bagId === bag.id || !t || bag.offer?.count === n) return;
  if (suggest({ bag, technique: t, bags: state.bags, brews: state.brews, settings: state.settings }).offer && offerFor(bag, t)) await saveBag({ ...bag, offer: { count: n } });
}

/** Opening or coming back to the app: straight to the rating, unless I am probably still pouring. */
async function resume(first) {
  const w = waiting();
  if (!w) return first && go('home');
  if (sheet.open || !['home', 'recipe'].includes(ui.screen)) return;
  if (Date.now() - Date.parse(w.brewedAt) < BREW_MS) return first && go('recipe', w.bagId);
  return go('rate', w.id);
}

function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }
function show(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const close = () => sheet.open && sheet.close();
const ask = (title, text, label, action, id = '') => show(`<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="big" data-do="${action}" data-id="${esc(id)}">${esc(label)}</button><button class="big light" data-do="close">Cancel</button>`);
const problem = text => { const e = $('#err'); e.textContent = text; e.hidden = false; e.scrollIntoView({ block: 'center' }); };
const val = id => document.getElementById(id).value.trim();

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('photo'))), 'image/jpeg', 0.8));
    return { data: await blob.arrayBuffer(), type: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}

function readTechnique() {
  const t = ui.draft;
  Object.assign(t, { name: val('tname'), link: val('tlink'), done: val('tdone'), notes: val('tnotes') });
  t.pours = t.pours.map((p, i) => ({ time: val('pt' + i), to: Math.round(num(val('pw' + i))) || 0, note: val('pn' + i) }));
  for (const k of ['light', 'medium', 'dark']) t.start[k] = { grind: Math.round(num(val('g-' + k)) * 10) / 10, temp: Math.round(num(val('c-' + k))) };
  return t;
}
const readRating = () => { const d = ui.draft; d.finishTime = val('finishTime'); d.note = val('note'); if ($('#paper')) d.paper = val('paper'); };
const stay = () => { const y = scrollY; render(); scrollTo(0, y); };
const gearLabels = { grinder: 'Grinder', dripper: 'Dripper', kettle: 'Kettle', paper: 'Paper in use' };

let found = null, finding = null; // recipes from the web, for one coffee, until the app closes
function onlineBox(bag) {
  if (finding === bag.id) return '<h2>Searching…</h2><p role="status">This can take a minute or two. You can close this and carry on.</p>';
  const f = found?.bagId === bag.id ? found : null;
  if (!f?.list.length) return `<h2>Recipes from the web</h2><p>${f ? esc(f.error) : 'Looks for published recipes that suit this coffee. Costs a few cents.'}</p>${finding ? '' : `<button class="link" data-do="findOnline">${f ? 'Search again' : 'Find online'}</button>`}`;
  return `<h2>Recipes from the web</h2>${f.list.map((r, i) => `<div class="found"><p><b>${esc(r.name)}</b>${r.author ? ', ' + esc(r.author) : ''}. ${esc(r.why)}</p><p>${r.technique.pours.length} pour${r.technique.pours.length === 1 ? '' : 's'}${r.temp ? `, ${r.temp} °C` : ''}${r.grind === 'unknown' ? '' : `, ${esc(r.grind)}`}.</p><button class="link" data-do="useFound" data-v="${i}">Check and use</button><a class="link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(r.url).hostname.replace(/^www\./, ''))}</a></div>`).join('')}`;
}

// Fills only what I have not typed myself, and points out what is missing or unsure.
function fillLabel({ bag, unclear }) {
  const before = ui.draft.read || {};
  for (const [k, v] of Object.entries(bag)) {
    const el = document.getElementById(k), mine = el.value.trim() && el.value.trim() !== before[k];
    if (!mine) el.value = v;
    mark(el, mine ? '' : !v ? 'Not found' : unclear.includes(k) ? 'Please check' : '');
  }
  ui.draft.read = bag;
  if (['region', 'variety'].some(k => bag[k] && unclear.includes(k))) $('details').open = true;
  toast('Filled in. Please check it.');
}
function mark(el, note) {
  if (el.id === 'roastDate') { $('label[for=roastDate]').textContent = note === 'Not found' ? 'Roast date not found. Please add it.' : note ? 'Roast date. Please check it.' : 'Roast date'; return; }
  const f = el.closest('.field'); f.querySelector('.mark')?.remove();
  if (note) f.insertAdjacentHTML('afterbegin', `<span class="mark">${note}</span>`);
}
// Reads a recipe into the technique form. Nothing is saved until I tap Save.
function readInto(q, b) {
  const draft = ui.draft, here = () => ui.draft === draft && ui.screen === 'technique', name = b.textContent;
  b.disabled = true; b.textContent = 'Reading…'; $('#err').hidden = true;
  slow({ action: 'readRecipe', ...q }).then(r => {
    if (!here()) return;
    const t = fromRecipe(r.recipes[0]); readTechnique();
    Object.assign(draft, t, { name: draft.name || t.name, link: draft.link || t.link, active: draft.active, basedOn: draft.basedOn });
    render(); scrollTo(0, 0); toast('Filled in. Check it, then tap Save.');
  }, e => here() && problem(`${e.message}${q.url ? ' You can also paste the recipe text.' : ''}`)).finally(() => { if (b.isConnected) { b.disabled = false; b.textContent = name; } });
}

const actions = {
  go: d => go(d.to, d.id || null),
  close,
  update() { updating = true; waitingWorker?.postMessage('update'); },

  // Recipe
  async technique(d) { await saveBag({ ...get('bags', ui.id), techniqueId: d.id }); await markOffer(get('bags', ui.id)); stay(); },
  async keep() {
    const bag = get('bags', ui.id), t = firstTechnique(bag, state), s = suggest({ bag, technique: t, bags: state.bags, brews: state.brews, settings: state.settings });
    await saveBag({ ...bag, kept: [...(bag.kept || []), { techniqueId: root(t), grind: s.grind, temp: s.temp, after: cupsOf(bag).at(-1).id }] }); stay();
  },
  async unkeep() {
    const bag = get('bags', ui.id), t = firstTechnique(bag, state);
    await saveBag({ ...bag, kept: (bag.kept || []).filter(k => k.techniqueId !== root(t)) }); stay();
  },
  async tryOther(d) { const b = get('bags', ui.id); await saveBag({ ...b, techniqueId: d.id, offer: { count: cupsOf(b).length, dismissed: true } }); stay(); },
  async notNow() { const b = get('bags', ui.id); await saveBag({ ...b, offer: { count: cupsOf(b).length, dismissed: true } }); stay(); },
  async brew() {
    const w = waiting(), bag = get('bags', ui.id);
    if (w) return show(`<h2>First, how was your ${esc(nick(get('bags', w.bagId)))}?</h2><p>That cup is still waiting for a rating.</p><button class="big" data-do="rateFirst" data-id="${w.id}">Rate it</button><button class="big light" data-do="notBrewed" data-id="${w.id}">I didn't brew it</button><button class="big light" data-do="close">Cancel</button>`);
    const t = firstTechnique(bag, state), s = suggest({ bag, technique: t, bags: state.bags, brews: state.brews, settings: state.settings }), g = state.settings.gear;
    await put('brews', { bagId: bag.id, techniqueId: t.id, technique: structuredClone(t), grinder: g.grinder, dripper: g.dripper, paper: g.paper, dose: DOSE, water: WATER, temp: s.temp, grind: s.grind,
      suggestedChange: s.change || s.declined || null, accepted: !!s.change, status: 'waiting', brewedAt: new Date().toISOString(), score: null, tastes: [], finishTime: '', note: '' });
    if (bag.techniqueId !== t.id) await saveBag({ ...bag, techniqueId: t.id });
    render(); scrollTo(0, 0);
  },
  rateFirst: d => { close(); return go('rate', d.id); },
  async notBrewed(d) { const b = get('brews', d.id || waiting().id); await remove('brews', b.id); close(); await go('recipe', ui.screen === 'recipe' ? ui.id : b.bagId); toast('Removed. Nothing was learned from it.'); },
  paper() { const now = state.settings.gear.paper; show(`<h2>Paper in use</h2><div class="pick">${[...new Set([now, 'Hario 01', 'Cafec 01', 'Timemore 01'])].map(p => `<button class="${p === now ? 'on' : ''}" data-do="setPaper" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>${field('gv', 'Other', '', 'maxlength="40"')}<button class="big" data-do="setPaper">Save</button><button class="big light" data-do="close">Cancel</button>`); },
  async setPaper(d) { const v = d.v || val('gv'); if (v) await saveSettings({ gear: { ...state.settings.gear, paper: v } }); close(); stay(); },
  fit() {
    const bag = get('bags', ui.id), t = firstTechnique(bag, state);
    const f = bestFit({ bag, techniques: state.techniques, bags: state.bags, brews: state.brews, settings: state.settings });
    const c = t.basedOn ? null : adjustedCopy(t, bag, state.settings), at = x => suggest({ bag, technique: x, bags: state.bags, brews: state.brews, settings: state.settings })[c.lever];
    const a = c && at(t) === c.from && at(c.technique) === c.to ? c : null; // once shared cups decide the settings, a copy would change nothing
    const fits = sameWay(f.technique, t), have = a && live(state.techniques).find(x => x.basedOn === t.id && x.name === a.technique.name);
    const unit = a && (a.lever === 'grind' ? [a.from.toFixed(1), a.to.toFixed(1)] : [a.from + ' °C', a.to + ' °C']);
    show(`<h2>A better fit for ${esc(bag.name)}</h2>
      <div class="box"><h2>${fits ? `${esc(t.short)} already fits best` : esc(f.technique.name)}</h2><p>${f.own ? 'From your cups' : 'Early guess'}: ${esc(f.why)}.</p>${fits ? '' : `<button class="link" data-do="useFit" data-id="${esc(f.technique.id)}">Use ${esc(f.technique.short)}</button>`}</div>
      <div class="box">${a ? `<h2>${esc(a.technique.name)}</h2><p>Early guess: ${esc(a.why)}. It starts at ${unit[1]} instead of ${unit[0]}, everything else is the same. It is saved as its own technique and shares its cups with ${esc(t.short)}.</p><button class="link" data-do="${have ? 'useFit' : 'saveCopy'}" data-id="${have ? esc(have.id) : ''}">${have ? 'Use it' : 'Save and use it'}</button>` : `<h2>No adjusted version</h2><p>${c ? 'Your own cups already decide the settings here.' : `Nothing about this coffee calls for changing ${esc(t.short)}.`} Your ratings will fine-tune it.</p>`}</div>
      ${online() && state.drive.searching ? `<div class="box" id="online">${onlineBox(bag)}</div>` : ''}
      <button class="big light" data-do="close">Close</button>`);
  },
  findOnline() {
    const bag = get('bags', ui.id), box = () => ui.id === bag.id && sheet.open && $('#online');
    finding = bag.id; box().innerHTML = onlineBox(bag);
    const facts = Object.fromEntries(['name', 'roaster', 'origin', 'process', 'variety', 'altitude', 'roast', 'tastes'].map(k => [k, bag[k]]));
    slow({ action: 'findRecipes', bag: facts, gear: { dripper: state.settings.gear.dripper } }).then(r => {
      const l = r.recipes.map(x => ({ ...x, technique: fromRecipe(x) })).filter(x => !checkTechnique({ ...x.technique, start: emptyTechnique().start }, state.settings).length);
      found = { bagId: bag.id, list: l, error: l.length ? '' : 'No complete recipe was found for this coffee.' };
    }, e => { found = { bagId: bag.id, list: [], error: e.message }; }).finally(() => {
      finding = null;
      if (box()) box().innerHTML = onlineBox(bag); else toast(found.list.length ? `Recipes for ${bag.name} are ready, under Find a better fit.` : found.error);
    });
  },
  async useFound(d) { const t = found.list[+d.v].technique, b = found.bagId; close(); await go('technique', null, t, b); },
  async useFit(d) { const t = get('techniques', d.id); if (!t.active) await put('techniques', { ...t, active: true }); close(); await actions.technique(d); scrollTo(0, 0); },
  async saveCopy() {
    const bag = get('bags', ui.id), t = firstTechnique(bag, state), n = await put('techniques', { ...adjustedCopy(t, bag, state.settings).technique, order: Date.now() });
    close(); await actions.technique({ id: n.id }); scrollTo(0, 0);
  },

  // Reading labels and recipes. These take a while, so the app stays usable meanwhile.
  scan(d, b) {
    const draft = ui.draft, here = () => ui.draft === draft && ui.screen === 'label', list = Object.values(draft.photos);
    b.disabled = true; b.textContent = 'Reading the label…'; $('#err').hidden = true;
    (async () => {
      for (const p of list) await sendPhoto(p);
      return slow({ action: 'scan', photoIds: list.map(p => p.id) });
    })().then(r => here() && fillLabel(r), e => here() && problem(`The label could not be read. ${e.message} Your photo is kept, and you can type the details.`))
      .finally(() => { if (here()) { b.disabled = false; b.textContent = 'Read the label again'; } });
  },
  readLink(d, b) {
    const link = val('tlink');
    if (!/^https?:\/\/\S+$/i.test(link)) return problem('Add the link first. It must start with https://');
    readInto({ url: link }, b);
  },
  pasteText() { show('<h2>Paste a recipe text</h2><p>Copy the recipe from a page or a video description. It needs the weights and times.</p><label class="field" for="rtext">Recipe text<textarea class="in" id="rtext" maxlength="20000" style="min-height:180px"></textarea></label><button class="big" data-do="readText">Read it</button><button class="big light" data-do="close">Cancel</button>'); },
  readText() { const text = val('rtext'); if (!text) return; close(); readInto({ text }, $('[data-do=pasteText]')); },

  // Google Drive
  testDrive(d, b) {
    const to = { url: val('dlink'), pin: val('dpin') }, draft = ui.draft, here = () => ui.draft === draft && ui.screen === 'drive';
    if (!LINK.test(to.url)) return problem('This is not a script link. It starts with https://script.google.com and ends in /exec.');
    if (to.pin.length < 12) return problem('The PIN has 12 characters or more.');
    b.disabled = true; b.textContent = 'Testing…'; $('#err').hidden = true;
    call({ action: 'ping' }, to).then(async r => {
      const other = state.drive?.url !== to.url;
      await saveDrive({ ...to, tested: true, blocked: false, error: '', reading: r.reading, searching: r.searching, ...(other ? { rev: 0, sent: {}, photos: [] } : {}) });
      if (here()) { await go('drive'); toast('The connection works.'); }
      syncSoon();
    }).catch(e => { if (here()) problem(e.message); }).finally(() => { if (here() && b.isConnected) { b.disabled = false; b.textContent = 'Test connection'; } });
  },
  async startDrive() { await saveDrive({ on: true }); await go('drive'); actions.syncNow(); },
  syncNow() { if (!$('#driveState')) return; $('#driveState').textContent = 'Saving to Drive…'; sync().then(n => { refresh(n); if (!state.drive.error && !pending()) toast('Everything is saved to Drive.'); }); },
  askDisconnect() { ask('Disconnect Google Drive?', 'Your coffees stay on this phone and in Drive. New changes are no longer sent.', 'Disconnect', 'disconnect'); },
  async disconnect() { await saveDrive({ on: false, tested: false, pin: '', error: '' }); close(); await go('drive'); },

  // Bags
  askFinish() {
    const b = get('bags', ui.id);
    ask(`Finish ${b.name}?`, `Its photos are deleted from this phone${online() ? ' and from Google Drive' : ''}. The details, your cups and the best recipe stay, under Finished bags.`, 'Finish and delete photos', 'finish');
  },
  async finish() { const b = get('bags', ui.id); await saveBag({ ...b, status: 'finished', finishedAt: new Date().toISOString(), photoIds: [] }); close(); await go('home'); toast(`${b.name} is finished. Its photos are deleted.`); },
  async reopen(d) { await saveBag({ ...get('bags', d.id), status: 'open', finishedAt: null }); await go('recipe', d.id); },
  async again(d) {
    const { id, createdAt, updatedAt, status, finishedAt, kept, offer, techniqueId, startFrom, ...b } = get('bags', d.id), top = best(cupsOf(get('bags', d.id)));
    const from = top ? { techniqueId: top.techniqueId, grind: top.grind, temp: top.temp, score: top.score, grinder: top.grinder, dripper: top.dripper } : startFrom;
    await go('label', null, { ...b, roastDate: '', photoIds: [], boughtFrom: id, ...(from ? { startFrom: from } : {}) });
  },
  askDelete(d) { ask('Delete this coffee?', 'Its cups and photos are deleted too, and the app forgets what it learned from them. This cannot be undone.', 'Delete', 'deleteBag', d.id); },
  async deleteBag(d) { await removeBag(d.id); close(); await go('home'); toast('Deleted.'); },
  dropPhoto(d) { delete ui.draft.photos[d.side]; setSlot(d.side); },
  async saveLabel() {
    const { bag, photos } = ui.draft, f = Object.fromEntries(['name', 'roaster', 'origin', 'region', 'process', 'variety', 'altitude', 'roast', 'roastDate', 'tastes'].map(k => [k, val(k)]));
    if (!f.name) return problem('Please add the coffee name.');
    if (f.roastDate && f.roastDate > today()) return problem('The roast date is in the future. Please check it.');
    const chosen = val('picture'), picture = chosen || pictureFor(f.tastes), list = Object.values(photos);
    const r = await saveBag({ ...bag, ...f, picture, pictureChosen: !!chosen, colour: pic(picture).bg, photoIds: [...list.map(p => p.id), ...ui.draft.away], status: bag.status || 'open', createdAt: bag.createdAt || new Date().toISOString() }, list.filter(p => !(bag.photoIds || []).includes(p.id)));
    await go('recipe', r.id);
  },

  // Rating
  score(d) { readRating(); ui.draft.score = +d.v; stay(); },
  taste(d) { readRating(); const t = ui.draft.tastes; ui.draft.tastes = t.includes(d.v) ? t.filter(x => x !== d.v) : d.v === 'balanced' ? ['balanced'] : [...t.filter(x => x !== 'balanced'), d.v]; stay(); },
  used() { readRating(); ui.draft.used = true; stay(); },
  step(d) { readRating(); const x = ui.draft, [lo, hi] = d.k === 'grind' ? [0, 20] : [60, 100]; x[d.k] = Math.min(hi, Math.max(lo, Math.round((x[d.k] + +d.v) * 10) / 10)); stay(); },
  async saveRating() {
    readRating();
    const b = get('brews', ui.id), { used, ...d } = ui.draft, was = b.status === 'rated';
    if (d.finishTime && !/^\d{1,2}:[0-5]\d$/.test(d.finishTime)) return toast('Write the finish time like 2:38.');
    await put('brews', { ...b, ...d, paper: d.paper || b.paper, status: 'rated' });
    if (was) return go('recipe', b.bagId);
    const bag = get('bags', b.bagId), t = firstTechnique(bag, state);
    await go('home');
    if (t) { const s = suggest({ bag, technique: t, bags: state.bags, brews: state.brews, settings: state.settings }); toast(`Saved. Next time: ${s.change ? s.title.replace('One change today: ', '') : 'the same recipe'}.`); }
  },
  async deleteCup() { const b = get('brews', ui.id); await remove('brews', b.id); await go('recipe', b.bagId); toast('Cup deleted.'); },

  // Gear and techniques
  editGear(d) {
    if (d.k === 'paper') return actions.paper();
    const g = state.settings.gear, r = state.settings.grindRange, m = state.settings.grindLimits;
    show(`<h2>${gearLabels[d.k]}</h2>${field('gv', 'Name', g[d.k], 'maxlength="40"')}${d.k === 'grinder' ? `<div class="fields">${field('glo', 'Finest I use', r[0].toFixed(1), 'inputmode="decimal"')}${field('ghi', 'Coarsest I use', r[1].toFixed(1), 'inputmode="decimal"')}${field('gmin', 'Finest allowed', m[0].toFixed(1), 'inputmode="decimal"')}${field('gmax', 'Coarsest allowed', m[1].toFixed(1), 'inputmode="decimal"')}</div><p>Suggestions may leave your usual range, never the allowed one.</p>` : ''}${d.k === 'kettle' ? '' : '<p>Old cups keep the gear they were made with. With a new grinder or dripper, each coffee starts learning again.</p>'}<p class="err" id="err" role="alert" hidden></p><button class="big" data-do="saveGear" data-k="${d.k}">Save</button><button class="big light" data-do="close">Cancel</button>`);
  },
  async saveGear(d) {
    const v = val('gv'), change = { gear: { ...state.settings.gear, [d.k]: v } };
    if (!v) return problem('Please add a name.');
    if (d.k === 'grinder') {
      const r = ['glo', 'ghi', 'gmin', 'gmax'].map(k => Math.round(num(val(k)) * 10) / 10);
      if (!(r[0] >= 0 && r[1] > r[0])) return problem('The first number must be lower than the second.');
      if (!(r[2] <= r[0] && r[3] >= r[1])) return problem('Your usual range must be inside the allowed one.');
      change.grindRange = r.slice(0, 2); change.grindLimits = r.slice(2);
    }
    await saveSettings(change); close(); stay();
  },
  addPour() { readTechnique().pours.push({ time: '', to: '', note: '' }); stay(); },
  dropPour(d) { readTechnique().pours.splice(+d.v, 1); stay(); },
  scale() {
    const t = readTechnique(), total = t.pours.at(-1)?.to;
    if (!total) return problem('Fill in the weights first.');
    t.pours = scalePours(t.pours); stay(); toast(total === WATER ? `It already ends at ${WATER} g.` : `Changed from ${total} g to ${WATER} g. Check the new weights.`);
  },
  async saveTechnique() {
    const t = readTechnique(), bad = checkTechnique(t, state.settings);
    if (t.link && !/^https?:\/\/\S+$/i.test(t.link)) bad.push('The link must start with https://');
    if (bad.length) return problem(bad.join(' '));
    const old = get('techniques', t.id);
    const n = await put('techniques', { order: Date.now(), ...t, short: old && old.name === t.name ? old.short : t.name.length > 22 ? t.name.slice(0, 21) + '…' : t.name });
    if (ui.forBag) { const b = ui.forBag; await saveBag({ ...get('bags', b), techniqueId: n.id }); await go('recipe', b); return toast('Saved as its own technique.'); }
    await go('gear'); toast('Technique saved.');
  },
  async switch() { const t = get('techniques', ui.id); await put('techniques', { ...t, active: !t.active }); await go('gear'); },
  askDropTechnique() { ask('Delete this technique?', 'Cups made with it stay. To hide it for a while, switch it off instead.', 'Delete', 'dropTechnique'); },
  async dropTechnique() { await remove('techniques', ui.id); close(); await go('gear'); },

  // Backup
  backup() {
    show(`<h2>Backup</h2><p>A backup file keeps your coffees, cups, techniques and gear, but not the photos.</p><p>${stampText(state.settings.lastBackup)}</p>
      <button class="big" data-do="export">Save a backup file</button><button class="big light" data-do="pickBackup">Load a backup file</button><input type="file" id="backupFile" hidden><p class="err" id="err" role="alert" hidden></p><button class="big light" data-do="close">Close</button>`);
  },
  pickBackup() { $('#backupFile').click(); },
  async export() {
    const file = new File([buildBackup(state)], `coffee-backup-${today()}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; saveFile(file); }
    } else saveFile(file);
    await saveSettings({ lastBackup: new Date().toISOString() }); close(); stay(); toast('Backup file made.');
  },
  async applyBackup() { await loadBackup(pendingBackup); pendingBackup = null; close(); await go('home'); toast('Backup loaded.'); },
};
let pendingBackup = null;
function saveFile(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

function setSlot(side) {
  const p = ui.draft.photos[side], s = $('#slot-' + side);
  s.classList.toggle('full', !!p); s.style.backgroundImage = p ? `url(${photoUrl(p)})` : ''; s.querySelector('button').hidden = !p; $('#read').hidden = !Object.keys(ui.draft.photos).length;
}

let busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  try { await fn(); } catch (e) { console.error(e); toast('That did not save. Please try again.'); } finally { busy = false; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) run(() => actions[b.dataset.do](b.dataset, b)); });
document.addEventListener('input', e => {
  const err = $('.err:not([hidden])'); if (err) err.hidden = true;
  e.target.closest('.field')?.querySelector('.mark')?.remove();
  if (!e.target.matches('[data-clock]')) return; // the iPhone number pad has no colon, so 238 becomes 2:38
  const n = e.target.value.replace(/\D/g, '').slice(0, 4);
  e.target.value = n.length > 2 ? `${n.slice(0, -2)}:${n.slice(-2)}` : n;
});
document.addEventListener('change', e => {
  const file = e.target.files?.[0], side = e.target.dataset?.photo;
  if (!file) return;
  if (side) run(async () => {
    const draft = ui.draft;
    try { const p = await shrink(file); draft.photos[side] = { id: newId(), side, ...p }; if (ui.draft === draft) setSlot(side); } catch { toast('This photo could not be opened.'); }
    e.target.value = '';
  });
  else if (e.target.id === 'backupFile') run(async () => {
    const r = readBackup(await file.text()); e.target.value = '';
    if (r.error) return problem(r.error);
    pendingBackup = r.data;
    const d = r.data, n = (l, w) => `${live(l).length} ${w}${live(l).length === 1 ? '' : 's'}`;
    ask('Load this backup?', `Saved ${dayName(d.savedAt)}. It holds ${n(d.bags, 'coffee')}, ${n(d.brews, 'cup')} and ${n(d.techniques, 'technique')}. It is added to what is on this phone, and the newest version of each item is kept.`, 'Load it', 'applyBackup');
  });
});
sheet.addEventListener('click', e => { if (e.target === sheet) close(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.settings) { run(() => resume(false)); registration?.update().catch(() => {}); syncSoon(); } });
addEventListener('online', syncSoon);

// Offline use, and a clear message when a new version is ready
let registration, waitingWorker, updating = false;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(r => {
    registration = r;
    const ready = w => { waitingWorker = w; $('#update').hidden = false; };
    if (r.waiting && navigator.serviceWorker.controller) ready(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); }); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
}

try { await open(); await resume(true); syncSoon(); } catch (e) {
  console.error(e);
  app.innerHTML = '<div class="screen"><h1>Coffee could not open</h1><p style="margin-top:12px;font-size:17px;line-height:1.45">Your saved coffees could not be read. Close the app fully and open it again. Private browsing does not work.</p></div>';
}
