// RoamCut. Author: Ajay Reddy Gopu
/** The whole RoamCut palette: mocha, vanilla and white. Add no other colours. */
export const palette = {
  white: '#ffffff',
  espresso: '#3a271d',
  mocha: '#6b4a36',
  latte: '#8a6446',
  vanilla: '#e6cfae',
  cream: '#f7f1e9',
  foam: '#fbf5ec',
  biscuit: '#f0dfc8',
  ink: '#2e1f18',
  muted: '#57483f',
  line: '#e6dccf',
  outline: '#8a7a6d',
  /** The main button. Text sits on the first three colours; vanilla is only the glow. */
  accent: ['#3a271d', '#6b4a36', '#8a6446', '#e6cfae'],
  accentStops: [0, 0.45, 0.86, 1],
} as const;
