// RoamCut. Author: Ajay Reddy Gopu
/**
 * The whole RoamCut palette: mocha and vanilla, warmed by a sunset of honey, apricot,
 * coral and blush. Text is always ink, muted, mocha or white. Add no other colours,
 * except on the map, which uses ordinary map colours.
 */
export const palette = {
  white: '#ffffff',
  espresso: '#3a271d',
  mocha: '#6b4a36',
  latte: '#8a6446',
  vanilla: '#e6cfae',
  cream: '#fdf4e9',
  foam: '#fffaf3',
  biscuit: '#fbe3c8',
  clay: '#b4532c',
  honey: '#f2b33d',
  apricot: '#f58f4c',
  coral: '#e8694a',
  blush: '#f8c4b3',
  ink: '#2e1f18',
  muted: '#57483f',
  line: '#eedfce',
  outline: '#8a7a6d',
  /** The main button. White text sits on the first three; apricot is the glow at the end. */
  accent: ['#7a3f26', '#b4532c', '#bf552b', '#f58f4c'],
  accentStops: [0, 0.6, 0.86, 1],
  /** Large soft areas, like early light. Ink text only. */
  dawn: ['#fff6e6', '#ffe2c2', '#fbd0bd'],
} as const;

/** Matching pairs for tiles: a soft background and a lively icon. */
export const tones = {
  honey: { soft: ['#fff8e3', '#ffe3a8'], bold: ['#fbd067', '#ee9f33'] },
  apricot: { soft: ['#fff1e4', '#ffd0aa'], bold: ['#fdb26e', '#ee7f42'] },
  coral: { soft: ['#fff0ea', '#fbc9b8'], bold: ['#f8a283', '#e2694a'] },
  caramel: { soft: ['#fbf1e6', '#ecccab'], bold: ['#e0ac7a', '#bd7f4e'] },
} as const;
export type Tone = keyof typeof tones;
