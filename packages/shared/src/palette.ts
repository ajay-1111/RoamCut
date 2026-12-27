// RoamCut. Author: Ajay Reddy Gopu
/**
 * The whole RoamCut palette: white surfaces and mocha text, with red and blue for life.
 * Cards are always white with a thin line. Colour goes into gradients on buttons,
 * outline icons and drawings. The map alone uses ordinary map colours.
 */
export const palette = {
  white: '#ffffff',
  ink: '#2a1d17',
  muted: '#5b4d45',
  mocha: '#5f4133',
  red: '#b93a32',
  blue: '#1f5fbf',
  /** Quiet buttons, text bubbles and small labels. Neutral, never yellow. */
  mist: '#f6f4f3',
  line: '#e8e3e0',
  outline: '#8a7d76',
  /** The main button: mocha warming into red. White text passes on every part. */
  accent: ['#5a392b', '#8c3b2f', '#c23b34'],
  accentStops: [0, 0.5, 1],
} as const;

/** Gradients for outline icons. Each has two ends that are both easy to see on white. */
export const tones = {
  blue: ['#17479e', '#2f8fd8'],
  red: ['#a92b2c', '#ea5a4b'],
  mocha: ['#5a392b', '#b8604a'],
} as const;
export type Tone = keyof typeof tones;
