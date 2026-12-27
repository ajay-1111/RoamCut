// RoamCut. Author: Ajay Reddy Gopu
import type { Tone } from './palette.ts';

/** Outline icons on a 24 by 24 grid. Both apps draw from here. */
export const icons = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  map: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z',
  split: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.500 8h5M9.500 12h5',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c1-4 4-6 7.500-6s6.500 2 7.500 6',
  inbox: 'M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  family: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z',
  shirt: 'M8 4l4 2 4-2 5 4-3 3-2-1v10H8V10l-2 1-3-3z',
  deal: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  pass: 'M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM14 7v10',
  star: 'M12 4l2.500 5 5.500.800-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.800z',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 12h16',
  back: 'M14.500 5.500L8 12l6.500 6.500',
  next: 'M9.500 5.500L16 12l-6.500 6.500',
  close: 'M6 6l12 12M18 6L6 18',
  flip: 'M4 12a8 8 0 0 1 14-5l2 2M20 5v4h-4M20 12a8 8 0 0 1-14 5l-2-2M4 19v-4h4',
  chart: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
  people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 19.500c.800-3.500 3.200-5 6.500-5s5.700 1.500 6.500 5M16 4.500a3.500 3.500 0 0 1 0 6.300M18 14.800c2 .600 3.100 2.100 3.500 4.700',
  money: 'M3.500 6h17v12h-17zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6.500 9.500v.010M17.500 14.500v.010',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  help: 'M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v5H5a1 1 0 0 1-1-1zM20 13h-3v5h2a1 1 0 0 0 1-1zM17 18c0 2-2 3-4.500 3',
  store: 'M4 9.500V20h16V9.500M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5',
  clock: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM12 7.500V12l3 2',
  play: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM10.500 9l4.500 3-4.500 3z',
  food: 'M7 3v7a2.500 2.500 0 0 0 5 0V3M9.500 12.500V21M17 21v-7h-2.500V8c0-3 1-5 2.500-5z',
  wand: 'M4.500 19.500L14 10M17.500 3v5M15 5.500h5M20 12.500v3M18.500 14h3M9 3.500v3M7.500 5h3',
} as const;
export type IconName = keyof typeof icons;

/** The gradient each icon is drawn in, so the same thing always looks the same. */
export const iconTones: Record<IconName, Tone> = {
  home: 'red', map: 'blue', camera: 'red', split: 'blue', me: 'mocha', inbox: 'red', family: 'blue', shirt: 'red', deal: 'mocha', pen: 'blue',
  pass: 'red', star: 'red', shield: 'blue', film: 'red', back: 'mocha', next: 'mocha', close: 'mocha', flip: 'mocha', chart: 'blue', people: 'red',
  money: 'mocha', plug: 'blue', help: 'red', store: 'red', clock: 'blue', play: 'red', food: 'red', wand: 'blue',
};
