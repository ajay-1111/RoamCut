// RoamCut. Author: Ajay Reddy Gopu
import { art, gradients, type ArtName, type Layer } from '@roamcut/shared';
import { useId } from 'react';
import { cn } from '@/lib/utils';

const MOVES: Record<Layer['motion'], string | undefined> = {
  still: undefined, float: 'float 2.4s ease-in-out infinite alternate', sway: 'sway 2.8s ease-in-out infinite alternate', drift: 'drift 5.5s ease-in-out infinite alternate',
  spin: 'turn 40s linear infinite', pulse: 'pulse-soft 3s ease-in-out infinite alternate', twinkle: 'twinkle 1.4s ease-in-out infinite alternate', drop: 'drop 1s cubic-bezier(.3,1.3,.5,1) .2s both',
};

/** One of the shared drawings. The global reduced-motion rule makes it stand still. */
export function Art({ name, className, hidden }: { name: ArtName; className?: string; hidden?: boolean }) {
  const { label, layers, wide } = art[name];
  const id = useId();
  const fill = (value?: string) => (!value ? 'none' : value in gradients ? `url(#${id}-${value})` : value);
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio={wide ? 'xMidYMid slice' : 'xMidYMid meet'} className={cn('block', className)} {...(hidden ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}>
      <defs>
        {Object.entries(gradients).map(([key, colors]) => (
          <linearGradient key={key} id={`${id}-${key}`} x1="0" y1="0" x2={key === 'sky' || key === 'water' ? '0' : '1'} y2="1">
            {colors.map((color, i) => <stop key={color} offset={i / (colors.length - 1)} stopColor={color} />)}
          </linearGradient>
        ))}
      </defs>
      {(layers as Layer[]).map((layer, i) => (
        <g key={i} style={{ transformBox: 'view-box', transformOrigin: `${layer.at?.[0] ?? 50}% ${layer.at?.[1] ?? 50}%`, animation: MOVES[layer.motion], animationDelay: layer.delay ? `${layer.delay}ms` : undefined }}>
          {layer.shapes.map((s) => <path key={s.d} d={s.d} fill={fill(s.fill)} stroke={s.stroke} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" />)}
        </g>
      ))}
    </svg>
  );
}
