// RoamCut. Author: Ajay Reddy Gopu
import { icons, iconTones, tones, type IconName } from '@roamcut/shared';
import { useId } from 'react';

/** An outline icon drawn as a gradient line. It is decoration: the words beside it carry the meaning. */
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  const id = useId();
  const [from, to] = tones[iconTones[name]];
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className="shrink-0" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>
      <path d={icons[name]} stroke={`url(#${id})`} />
    </svg>
  );
}
