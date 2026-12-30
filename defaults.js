// All starting values live here, as data. First estimates for my grinder, not published values.
export const SCHEMA = 1;
export const DOSE = 15, WATER = 250;
export const TEMP_MIN = 86, TEMP_MAX = 98;
// Old on purpose: a backup must always win over untouched defaults after a reinstall.
const SEED = '2000-01-01T00:00:00.000Z';

export const SETTINGS = {
  id: 'settings', schemaVersion: SCHEMA, dose: DOSE, water: WATER,
  gear: { grinder: 'Timemore S3', dripper: 'Crystal Eye 01', kettle: 'Fish Smart 600 ml', paper: 'Hario 01' },
  grindRange: [6.0, 7.2], // my usual range
  grindLimits: [5.0, 8.0], // how far a suggestion may go: pour over in a copy of the S3 manual
  lastBackup: null, updatedAt: SEED,
};

const start = (grind, light, medium, dark) => ({ light: { grind, temp: light }, medium: { grind, temp: medium }, dark: { grind, temp: dark } });

export const TECHNIQUES = [
  {
    id: 'laminar', order: 1, name: 'Laminar', short: 'Laminar', active: true, tempRange: [90, 93], done: '2:15 to 2:45',
    notes: 'Medium-coarse. From Cupsight\'s owner.', link: '', basedOn: null, start: start(6.8, 93, 92, 90),
    pours: [
      { time: '0:00', to: 50, note: 'Low pour, gentle swirl, rest.' },
      { time: '0:40', to: 140, note: 'Kettle 2 to 3 cm above the coffee, small circles, unbroken stream.' },
      { time: '1:15', to: 250, note: 'Same, finished by 1:45. Gentle swirl.' },
    ], updatedAt: SEED,
  },
  {
    id: 'hoffmann', order: 2, name: 'Hoffmann one cup', short: 'Hoffmann', active: true, tempRange: [90, 98], done: '3:00',
    notes: 'Hotter water, medium-fine.', link: '', basedOn: null, start: start(6.2, 98, 95, 90),
    pours: [
      { time: '0:00', to: 50, note: 'Swirl, rest.' },
      { time: '0:45', to: 100, note: '' },
      { time: '1:10', to: 150, note: '' },
      { time: '1:30', to: 200, note: '' },
      { time: '1:50', to: 250, note: 'Finished by 2:00. Gentle swirl.' },
    ], updatedAt: SEED,
  },
  {
    id: 'lance', order: 3, name: 'Lance one and done', short: 'Lance', active: true, tempRange: [90, 92], done: '2:00 to 2:30',
    notes: 'Coarse. His recipe uses 225 g, set to 250 g here. The bloom comes from an unofficial guide, not from his video.',
    link: '', basedOn: null, start: start(7.2, 92, 91, 90),
    pours: [
      { time: '0:00', to: 45, note: 'Wet all the coffee, rest.' },
      { time: '0:45', to: 250, note: 'One steady pour.' },
    ], updatedAt: SEED,
  },
];

// Published recipes say "medium-fine", not a number. My starting guesses for the S3, in line with the techniques above.
export const GRIND_WORDS = { fine: 5.8, 'medium-fine': 6.2, medium: 6.5, 'medium-coarse': 6.8, coarse: 7.2 };

// Which technique suits which coffee. My estimates; own scores take over (see fit.js). First match wins.
export const FIT_RULES = [
  { process: ['natural', 'anaerobic'], technique: 'laminar', why: 'gentle pours suit natural and anaerobic coffees' },
  { roast: ['dark'], technique: 'lance', why: 'a coarse grind and few pours keep a dark roast from turning bitter' },
  { roast: ['light'], process: ['washed'], technique: 'hoffmann', why: 'hotter water and more pours help a light washed coffee' },
  { technique: 'laminar', why: 'it is a safe first choice' },
];

// One difference only, first match wins.
export const ADJUST_RULES = [
  { process: ['natural', 'anaerobic'], lever: 'temp', by: -1, tag: 'cooler', why: 'natural and anaerobic coffees often taste cleaner a little cooler' },
  { roast: ['dark'], lever: 'grind', by: 0.2, tag: 'coarser', why: 'dark roasts give their flavour quickly' },
  { roast: ['light'], minAltitude: 1900, lever: 'temp', by: 1, tag: 'hotter', why: 'light, high-grown beans are dense and need more heat' },
];
