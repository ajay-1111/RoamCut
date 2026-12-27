// RoamCut. Author: Ajay Reddy Gopu
import { palette, type Tone } from '@roamcut/shared';
import Svg, { Path } from 'react-native-svg';

const PATHS = {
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
} as const;
export type IconName = keyof typeof PATHS;

/** The colour family each icon sits on, so the same thing always looks the same. */
export const TONE: Partial<Record<IconName, Tone>> = {
  map: 'apricot', camera: 'coral', film: 'coral', split: 'honey', pen: 'apricot', deal: 'honey', shirt: 'coral', pass: 'honey', star: 'honey',
  inbox: 'apricot', family: 'caramel', shield: 'caramel', me: 'caramel', home: 'apricot',
};

/** Line icons, drawn here so they always match the palette. */
export function Icon({ name, size = 24, color = palette.ink, fill = 'none' }: { name: IconName; size?: number; color?: string; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d={PATHS[name]} />
    </Svg>
  );
}
