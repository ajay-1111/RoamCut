// RoamCut. Author: Ajay Reddy Gopu
/**
 * RoamCut's animated drawings. Each is a stack of layers, and each layer has one
 * gentle motion. Both apps draw from here, so a picture is only ever changed once.
 */
export type Motion = 'still' | 'float' | 'sway' | 'drift' | 'spin' | 'pulse' | 'twinkle' | 'drop';
type Shape = { d: string; fill?: string; stroke?: string; w?: number };
export type Layer = { motion: Motion; /** Where it turns or grows from, in percent. */ at?: [number, number]; delay?: number; shapes: Shape[] };

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
/** A soft round cloud. */
const cloud = (x: number, y: number, s: number) => `M${x} ${y}a${10 * s} ${10 * s} 0 0 1 ${4 * s} ${-19 * s}a${15 * s} ${15 * s} 0 0 1 ${28 * s} ${-5 * s}a${12 * s} ${12 * s} 0 0 1 ${20 * s} ${24 * s}z`;
/** A four-pointed sparkle. */
const spark = (x: number, y: number, s: number) => `M${x} ${y - s}q${s * 0.15} ${s * 0.85} ${s} ${s}q${-s * 0.85} ${s * 0.15} ${-s} ${s}q${-s * 0.15} ${-s * 0.85} ${-s} ${-s}q${s * 0.85} ${-s * 0.15} ${s} ${-s}z`;
const sparks = (list: [number, number, number][], fill = 'honey'): Shape[] => list.map(([x, y, s]) => ({ d: spark(x, y, s), fill }));

// A fill is a colour, or one of these names, which both apps draw as a gradient.
export const gradients = {
  sky: ['#ffe9bd', '#ffc48f', '#f79a78'],
  sun: ['#fff0b8', '#ffc750'],
  water: ['#c8684a', '#7d4330'],
  honey: ['#fbd067', '#ee9f33'],
  apricot: ['#fdb26e', '#ee7f42'],
  coral: ['#f8a283', '#e2694a'],
  mocha: ['#8f6246', '#5a3a2a'],
  paper: ['#ffffff', '#fff0dc'],
  glow: ['#fff3da', '#ffdcbc'],
} as const;

const back = (cx: number, cy: number, r: number): Layer => ({ motion: 'pulse', at: [(cx / 320) * 100, (cy / 200) * 100], shapes: [{ d: circle(cx, cy, r), fill: 'glow' }] });

export const art = {
  river: {
    label: 'A riverside at sunset, with a big wheel, a bridge and a small boat', wide: true,
    layers: [
      { motion: 'still', shapes: [{ d: 'M0 0h320v200H0z', fill: 'sky' }] },
      { motion: 'pulse', at: [73, 48], shapes: [{ d: circle(234, 96, 44), fill: '#ffe2a0' }, { d: circle(234, 96, 31), fill: 'sun' }] },
      { motion: 'drift', shapes: [{ d: cloud(36, 46, 0.9), fill: '#fff3e2' }, { d: cloud(196, 34, 0.7), fill: '#ffe6cd' }] },
      { motion: 'drift', delay: 1200, shapes: [{ d: 'M262 44q5-6 10 0q5-6 10 0M284 58q4-5 8 0q4-5 8 0', stroke: '#7a3f26', w: 2.2 }] },
      { motion: 'still', shapes: [{ d: 'M0 132v-26h18v-14h14v14h16v-34h9v-9l5-9l5 9v9h9v34h20v26zM268 132V98h12V84l7-10l7 10v14h26v34z', fill: '#a35a41' }, { d: 'M104 132l22-50 22 50', stroke: '#fff3e2', w: 4 }] },
      { motion: 'spin', at: [39.4, 41], shapes: [
        { d: `${circle(126, 82, 42)}M126 40v84M84 82h84M96.300 52.300l59.400 59.400M155.700 52.300l-59.400 59.400`, stroke: '#fffaf3', w: 3.2 },
        { d: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => circle(Math.round(126 + 42 * Math.cos((i * Math.PI) / 4)), Math.round(82 + 42 * Math.sin((i * Math.PI) / 4)), 5)).join(''), fill: 'coral' }] },
      { motion: 'still', shapes: [{ d: 'M0 130h320v70H0z', fill: 'water' }, { d: 'M176 131c22-30 62-30 84 0', stroke: '#fff3e2', w: 5 }, { d: 'M190 131v-12M204 131v-20M218 131v-23M232 131v-20M246 131v-12', stroke: '#fff3e2', w: 2 }] },
      { motion: 'drift', shapes: [{ d: 'M212 146h44M222 158h26M18 150h34M96 182h48M282 176h26', stroke: '#ffd08a', w: 4 }] },
      { motion: 'float', delay: 400, shapes: [{ d: 'M58 164h52l-8 14H66z', fill: '#fffaf3' }, { d: 'M82 162v-32l22 28z', fill: 'coral' }, { d: 'M79 160v-24l-14 22z', fill: 'honey' }] },
    ],
  },
  camera: {
    label: 'A camera with a glowing lens', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'float', shapes: [
        { d: box(96, 68, 128, 88, 20), fill: 'mocha' }, { d: 'M132 68l9-16h38l9 16z', fill: '#5a3a2a' }, { d: box(96, 92, 128, 12, 1), fill: 'apricot' },
        { d: circle(160, 112, 34), fill: 'paper' }, { d: circle(160, 112, 25), fill: '#5a3a2a' }, { d: circle(160, 112, 17), fill: 'coral' }, { d: circle(207, 82, 4.5), fill: '#ffe2a0' }] },
      { motion: 'twinkle', shapes: [{ d: circle(153, 105, 5), fill: '#fffaf3' }, ...sparks([[84, 58, 11], [240, 46, 8]])] },
      { motion: 'twinkle', delay: 900, shapes: sparks([[250, 128, 11], [78, 134, 7]], 'coral') },
    ],
  },
  pin: {
    label: 'A map pin landing on a folded map', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'still', shapes: [{ d: 'M70 118l58-18 64 18 58-18v58l-58 18-64-18-58 18z', fill: 'paper' }, { d: 'M128 100v58M192 118v58', stroke: '#f3cfa6', w: 2.5 }, { d: 'M84 150c30-24 46 12 74-6s44-22 78-16', stroke: '#f58f4c', w: 5 }] },
      { motion: 'pulse', at: [50, 69], shapes: [{ d: 'M142 138a18 6 0 1 0 36 0a18 6 0 1 0-36 0z', fill: '#e9c39b' }] },
      { motion: 'drop', shapes: [{ d: 'M160 136s-34-30-34-58a34 34 0 0 1 68 0c0 28-34 58-34 58z', fill: 'coral' }, { d: circle(160, 78, 14), fill: '#fffaf3' }] },
      { motion: 'twinkle', shapes: sparks([[92, 66, 9], [232, 60, 11]]) },
    ],
  },
  suitcase: {
    label: 'An open suitcase with clothes floating in', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'pulse', at: [74, 26], shapes: [{ d: circle(238, 52, 17), fill: 'sun' }] },
      { motion: 'float', shapes: [{ d: 'M112 46l13-9q11 9 22 0l13 9 10 14-12 9-5-4v32h-34V65l-5 4-12-9z', fill: 'coral' }] },
      { motion: 'float', delay: 700, shapes: [{ d: 'M180 52h32l5 46h-14l-7-28-7 28h-14z', fill: 'honey' }] },
      { motion: 'still', shapes: [{ d: 'M136 112v-9q0-8 8-8h32q8 0 8 8v9', stroke: '#5a3a2a', w: 6 }, { d: box(92, 110, 136, 62, 16), fill: 'mocha' }, { d: 'M116 110v62M204 110v62', stroke: '#f58f4c', w: 7 }, { d: box(148, 130, 24, 14, 5), fill: '#ffe2a0' }] },
    ],
  },
  receipt: {
    label: 'A receipt being shared, with coins', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'sway', at: [50, 20], shapes: [{ d: 'M116 34h88v124l-11-9-11 9-11-9-11 9-11-9-11 9-11-9-11 9z', fill: 'paper' }, { d: 'M132 58h36M132 76h56M132 94h46', stroke: '#e9c39b', w: 6 }, { d: 'M132 120h24M174 120h14', stroke: '#b4532c', w: 7 }] },
      { motion: 'float', shapes: [{ d: circle(224, 132, 22), fill: 'honey' }, { d: circle(224, 132, 14), stroke: '#fff0b8', w: 3 }] },
      { motion: 'float', delay: 600, shapes: [{ d: circle(96, 124, 17), fill: 'apricot' }, { d: circle(96, 124, 10), stroke: '#ffe2c2', w: 3 }] },
      { motion: 'twinkle', shapes: sparks([[232, 66, 10], [84, 68, 8]], 'coral') },
    ],
  },
  ticket: {
    label: 'A pass with a star', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'sway', at: [50, 50], delay: 500, shapes: [{ d: 'M92 74l128-22 5 27a11 11 0 0 0 4 22l5 27-128 22-5-27a11 11 0 0 0-4-22z', fill: 'honey' }] },
      { motion: 'sway', at: [50, 50], shapes: [{ d: 'M88 66h144v28a12 12 0 0 0 0 24v28H88v-28a12 12 0 0 0 0-24z', fill: 'coral' }, { d: 'M186 74v8M186 90v8M186 106v8M186 122v8', stroke: '#fff0ea', w: 4 }, { d: 'M136 82l7.500 15.500 17 2-12.500 11.800 3.300 17-15.300-8.500-15.300 8.500 3.300-17-12.500-11.800 17-2z', fill: '#fffaf3' }] },
      { motion: 'twinkle', shapes: sparks([[78, 48, 10], [246, 158, 9]]) },
    ],
  },
  letter: {
    label: 'A letter opening', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'float', shapes: [{ d: box(112, 46, 96, 84, 10), fill: 'paper' }, { d: 'M128 66h42M128 80h62M128 94h52', stroke: '#e9c39b', w: 6 }, { d: circle(196, 62, 11), fill: 'coral' }] },
      { motion: 'still', shapes: [{ d: 'M88 92l72 48 72-48v62q0 12-12 12H100q-12 0-12-12z', fill: 'apricot' }, { d: 'M92 162l50-36M228 162l-50-36', stroke: '#ffd9b8', w: 3 }] },
      { motion: 'twinkle', shapes: sparks([[80, 64, 9], [244, 72, 11]]) },
    ],
  },
  clapper: {
    label: 'A clapperboard and a play button', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'still', shapes: [{ d: box(98, 84, 124, 78, 14), fill: 'mocha' }, { d: circle(160, 123, 23), fill: 'honey' }, { d: 'M153 112l18 11-18 11z', fill: '#5a3a2a' }] },
      { motion: 'sway', at: [32, 41], shapes: [{ d: 'M98 80l6-24 120-14 2 22z', fill: 'coral' }, { d: 'M122 53l14 22M150 50l14 22M178 47l14 22M206 44l12 19', stroke: '#fff0ea', w: 6 }] },
      { motion: 'twinkle', shapes: sparks([[78, 118, 9], [246, 104, 11]]) },
    ],
  },
  compass: {
    label: 'A compass finding its way', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'still', shapes: [{ d: circle(160, 100, 58), fill: 'mocha' }, { d: circle(160, 100, 47), fill: 'paper' }, { d: 'M160 60v8M160 132v8M120 100h8M192 100h8', stroke: '#d9a878', w: 4 }] },
      { motion: 'sway', at: [50, 50], shapes: [{ d: 'M178 72l-12 34-12-12z', fill: 'coral' }, { d: 'M142 128l12-34 12 12z', fill: 'honey' }, { d: circle(160, 100, 5), fill: '#5a3a2a' }] },
      { motion: 'twinkle', shapes: sparks([[86, 52, 10], [240, 146, 9]]) },
    ],
  },
  shield: {
    label: 'A shield with a tick', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'float', shapes: [{ d: 'M160 38l50 18v40c0 32-22 54-50 64-28-10-50-32-50-64V56z', fill: 'apricot' }, { d: 'M160 50l39 14v32c0 25-17 42-39 51z', fill: '#f9a566' }, { d: 'M138 98l16 16 29-31', stroke: '#fffaf3', w: 9 }] },
      { motion: 'twinkle', shapes: sparks([[92, 66, 10], [236, 122, 10]]) },
    ],
  },
  deal: {
    label: 'A star award with coins', wide: false,
    layers: [
      back(160, 100, 84),
      { motion: 'still', shapes: [{ d: 'M136 118l-14 48 22-10 16 16 16-16 22 10-14-48z', fill: 'coral' }] },
      { motion: 'spin', at: [50, 42], shapes: [{ d: Array.from({ length: 12 }, (_, i) => circle(Math.round(160 + 38 * Math.cos((i * Math.PI) / 6)), Math.round(84 + 38 * Math.sin((i * Math.PI) / 6)), 11)).join('') + circle(160, 84, 40), fill: 'honey' }] },
      { motion: 'pulse', at: [50, 42], shapes: [{ d: circle(160, 84, 31), fill: 'paper' }, { d: 'M160 62l7 14.500 16 2-11.700 11 3 16-14.300-8-14.300 8 3-16-11.700-11 16-2z', fill: 'coral' }] },
      { motion: 'float', delay: 400, shapes: [{ d: circle(238, 132, 17), fill: 'apricot' }, { d: circle(238, 132, 10), stroke: '#ffe2c2', w: 3 }] },
      { motion: 'twinkle', shapes: sparks([[86, 60, 10], [82, 140, 8]]) },
    ],
  },
} satisfies Record<string, { label: string; wide: boolean; layers: Layer[] }>;
export type ArtName = keyof typeof art;
