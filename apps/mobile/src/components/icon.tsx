// RoamCut. Author: Ajay Reddy Gopu
import { icons, iconTones, palette, tones, type IconName } from '@roamcut/shared';
import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

export type { IconName };

/** An outline icon. `lively` draws the line as a gradient; otherwise it is one colour. */
export function Icon({ name, size = 24, color = palette.ink, lively }: { name: IconName; size?: number; color?: string; lively?: boolean }) {
  // Unique, so an icon on a hidden screen can never take this one's colours away.
  const id = useId().replaceAll(':', '');
  const [from, to] = tones[iconTones[name]];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {lively && (
        <Defs>
          {/* Measured on the whole icon, because a straight line has no box of its own. */}
          <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><Stop offset="0" stopColor={from} /><Stop offset="1" stopColor={to} /></LinearGradient>
        </Defs>
      )}
      <Path d={icons[name]} fill="none" stroke={lively ? `url(#${id})` : color} strokeWidth={lively ? 1.7 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
