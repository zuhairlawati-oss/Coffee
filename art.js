// One colour and one simple drawing per main taste. Small drawings use a 130 x 112 box.
const P = '#4a0f2e';
const petal = (cx, cy, n, r, f, o = 0) => Array.from({ length: n }, (_, i) => `<ellipse cx="${cx}" cy="${cy - r}" rx="${r * .56}" ry="${r * .82}" fill="${f}" transform="rotate(${(360 / n) * i + o} ${cx} ${cy})"/>`).join('');

export const PICTURES = {
  stone: { label: 'Stone fruit', bg: '#ffb067', deep: '#8a3208', words: 'apricot peach nectarine plum mango cherry papaya',
    svg: `<circle cx="74" cy="66" r="42" fill="#ff8f3f"/><path d="M74 24a42 42 0 0 1 0 84c16-22 16-62 0-84z" fill="#f4742a"/><path d="M74 26c0-10 4-16 12-20" fill="none" stroke="${P}" stroke-width="5" stroke-linecap="round"/><path d="M80 14C68 4 54 6 48 16c10 8 24 8 32-2z" fill="${P}"/>` },
  berry: { label: 'Berry', bg: '#c9ccf7', deep: '#2f3591', night: '#14152b', words: 'berry berries blueberry strawberry raspberry blackberry blackcurrant currant grape wine cranberry',
    svg: `<circle cx="50" cy="66" r="30" fill="#6f76d9"/><path d="M50 36a30 30 0 0 1 0 60c12-16 12-44 0-60z" fill="#5259bd"/><circle cx="94" cy="54" r="34" fill="#6f76d9"/><path d="M94 20a34 34 0 0 1 0 68c14-18 14-50 0-68z" fill="#5259bd"/><path d="M84 38l10-8 10 8-4 12H88z" fill="${P}"/>` },
  citrus: { label: 'Citrus', bg: '#ffe27a', deep: '#6b4a00', words: 'citrus lemon lime orange mandarin tangerine grapefruit bergamot yuzu clementine pomelo',
    svg: `<circle cx="72" cy="58" r="44" fill="#f5a800"/><circle cx="72" cy="58" r="37" fill="#fff3c4"/>${Array.from({ length: 8 }, (_, i) => `<path d="M72 53 L62 29 Q72 22 82 29z" fill="#ffc21f" transform="rotate(${i * 45} 72 58)"/>`).join('')}<path d="M104 88c10 2 18-2 22-12-11-3-19 1-22 12z" fill="${P}"/>` },
  floral: { label: 'Floral', bg: '#f9c6d8', deep: '#8f1d4f', words: 'floral flower flowers jasmine rose hibiscus lavender chamomile violet blossom elderflower tea',
    svg: `<path d="M70 62c-2 20-10 34-24 44" fill="none" stroke="${P}" stroke-width="5" stroke-linecap="round"/><path d="M58 92c-14 4-26-2-32-14 14-4 26 2 32 14z" fill="${P}"/>${petal(78, 48, 6, 25, '#e8608f')}${petal(78, 48, 6, 15, '#f58fb1', 30)}<circle cx="78" cy="48" r="10" fill="#ffd45e"/>` },
  chocolate: { label: 'Chocolate', bg: '#e3bfae', deep: '#54241a', night: '#1f1210', words: 'chocolate cocoa cacao mocha brownie',
    svg: `<g transform="rotate(-14 72 58)"><rect x="32" y="20" width="80" height="76" rx="10" fill="#6b3220"/>${[0, 1].map(r => [0, 1, 2].map(c => `<rect x="${38 + c * 24}" y="${26 + r * 33}" width="20" height="29" rx="5" fill="#8a4a31"/><path d="M${40 + c * 24} ${52 + r * 33}h16" stroke="#54241a" stroke-width="3" stroke-linecap="round"/>`).join('')).join('')}</g>` },
  nut: { label: 'Nut', bg: '#e9c3a0', deep: '#6b3a1a', night: '#1f150e', words: 'nut nuts nutty almond hazelnut walnut peanut pecan cashew macadamia pistachio praline',
    svg: `<path d="M18 74C22 34 62 14 114 18c4 46-30 82-72 80-14-1-24-10-24-24z" fill="#a9663a"/><path d="M114 18c4 46-30 82-72 80 40-14 62-42 72-80z" fill="#8a4f2b"/><path d="M30 84C46 54 74 32 106 24" fill="none" stroke="${P}" stroke-width="4" stroke-linecap="round"/>` },
  caramel: { label: 'Caramel', bg: '#ffd691', deep: '#7a3d06', words: 'caramel toffee honey sugar molasses syrup butterscotch vanilla maple panela date dates',
    svg: `<path d="M36 58 10 38l4 22-6 20z" fill="#c9701c"/><path d="M104 58l22-22-2 22 6 20z" fill="#c9701c"/><circle cx="70" cy="58" r="36" fill="#e58a2a"/><path d="M70 22a36 36 0 0 1 0 72c16-20 16-52 0-72z" fill="#cf7420"/><path d="M50 48c3-9 9-14 17-15" fill="none" stroke="#ffe2b3" stroke-width="5" stroke-linecap="round"/>` },
  other: { label: 'Other', bg: '#cfe3c8', deep: '#25572b', words: '',
    svg: `<path d="M24 44h72v18c0 24-14 38-36 38S24 86 24 62z" fill="#5f9a63"/><path d="M96 44v18c0 24-14 38-36 38 16-12 20-32 20-56z" fill="#4a8150"/><path d="M96 52c18-4 24 24-6 28" fill="none" stroke="#4a8150" stroke-width="7"/><path d="M46 32c-6-8 6-12 0-22M68 32c-6-8 6-12 0-22" fill="none" stroke="${P}" stroke-width="5" stroke-linecap="round"/>` },
};

/** The first taste on the bag that has a drawing decides. */
export function pictureFor(tastes) {
  for (const w of (tastes || '').toLowerCase().split(/[^a-z]+/)) for (const [k, p] of Object.entries(PICTURES)) if (w && p.words.split(' ').includes(w)) return k;
  return 'other';
}
export const pic = k => PICTURES[k] || PICTURES.other;
const mix = (hex, base, part) => '#' + [1, 3, 5].map(i => { const a = parseInt(hex.slice(i, i + 2), 16), b = parseInt(base.slice(i, i + 2), 16); return Math.round(b + (a - b) * part).toString(16).padStart(2, '0'); }).join('');
/** The colours of a bag's own screens. app.css has the neutral ones. A bag with a `night` colour gets dark pages. */
export const theme = k => {
  const { bg, deep, night } = pic(k), on = part => mix(bg, night || '#ffffff', part);
  return night
    ? { '--page': night, '--text': '#fff0e6', '--main': bg, '--on': night, '--field': night, '--rate': deep, '--bag': bg, '--pale': on(.12), '--peach': on(.18), '--mid': on(.26), '--full': on(.36), '--grind': '#ff9d5c', '--bad': '#ffb4a8', '--focus': bg, '--veil': 'rgba(0, 0, 0, .6)' }
    : { '--page': '#ffffff', '--text': P, '--main': deep, '--on': '#ffffff', '--field': '#ffffff', '--rate': bg, '--bag': bg, '--pale': on(.32), '--peach': on(.52), '--mid': on(.75), '--full': bg, '--grind': '#c2410c', '--bad': '#a3140f', '--focus': '#8a2458', '--veil': 'rgba(74, 15, 46, .45)' };
};
export const small = k => `<svg class="art" aria-hidden="true" width="130" height="112" viewBox="0 0 130 112">${pic(k).svg}</svg>`;
export const hero = k => `<svg class="heroart" aria-hidden="true" width="390" height="316" viewBox="0 0 390 316">${k === 'stone'
  ? `<circle cx="318" cy="196" r="118" fill="#ff8f3f"/><path d="M318 78a118 118 0 0 1 0 236c46-62 46-174 0-236z" fill="#f4742a"/><path d="M262 112c-22 20-34 46-34 76" fill="none" stroke="#ffd3a6" stroke-width="9" stroke-linecap="round"/><path d="M318 84c-4-24 8-46 30-56" fill="none" stroke="${P}" stroke-width="7" stroke-linecap="round"/><path d="M334 48c-30-26-66-22-84 2 28 20 60 20 84-2z" fill="${P}"/>`
  : `<g transform="translate(172 34) scale(2.2)">${pic(k).svg}</g>`}</svg>`;
