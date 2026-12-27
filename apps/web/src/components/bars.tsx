// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useId, useState } from 'react';

type Series = { name: string; values: number[] };
// Two series differ by lightness, which every kind of colour vision can tell apart.
const FILLS = ['#a94a28', '#e08a2e'];
const [W, H, BASE] = [640, 200, 176];

/** Picks a tidy top for the axis: 1, 2 or 5 times a power of ten. */
function tidy(top: number) {
  const step = 10 ** Math.floor(Math.log10(Math.max(top, 1)));
  return [1, 2, 5, 10].map((n) => n * step).find((n) => n >= top) ?? top;
}

/** Bars over time, one per day or week. Two series stack. Hover, tap or arrow keys read a value. */
export function Bars({ title, total, labels, series, show }: { title: string; total: string; labels: string[]; series: Series[]; show: 'count' | 'money' | 'usd' }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const sums = labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const top = tidy(Math.max(...sums, 1));
  const slot = W / Math.max(labels.length, 1);
  const width = Math.min(Math.max(slot - 2, 2), 24);
  const write = (n: number) => (show === 'money' ? `£${(n / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : show === 'usd' ? `$${(n / 1e6).toFixed(2)}` : n.toLocaleString('en-GB'));
  const move = (to: number) => setAt(Math.min(Math.max(to, 0), labels.length - 1));
  return (
    <figure className="flex min-w-0 animate-rise flex-col gap-3 rounded-lg border p-5" aria-labelledby={id}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span id={id} className="text-[15px] font-medium">{title}</span>
        <span className="text-2xl font-medium tracking-tight">{at === null ? total : write(sums[at] ?? 0)}</span>
      </figcaption>
      <p aria-live="polite" className="flex min-h-6 flex-wrap gap-x-4 text-[15px] text-muted-foreground">
        {at === null ? (series.length > 1 ? series.map((s, i) => <span key={s.name} className="flex items-center gap-2"><i className="size-3 rounded-full" style={{ background: FILLS[i] }} />{s.name}</span>) : `${labels[0]} to ${labels.at(-1)}`)
          : <>{labels[at]}{series.length > 1 && series.map((s) => <span key={s.name}>{`${s.name} ${write(s.values[at] ?? 0)}`}</span>)}</>}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${total} in total. Use the arrow keys to read each bar.`} tabIndex={0}
        className="w-full touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); move(Math.floor(((e.clientX - box.left) / box.width) * labels.length)); }}
        onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') move((at ?? -1) + 1); if (e.key === 'ArrowLeft') move((at ?? labels.length) - 1); }}
      >
        {[0.5, 1].map((part) => <line key={part} x1="0" x2={W} y1={BASE - part * 160} y2={BASE - part * 160} stroke="#eedfce" />)}
        <text x="0" y="11" fontSize="13" fill="#57483f">{write(top)}</text>
        {labels.map((label, i) => {
          let y = BASE;
          return (
            <g key={label} opacity={at === null || at === i ? 1 : 0.45}>
              {series.map((s, n) => {
                const height = ((s.values[i] ?? 0) / top) * 160;
                if (height < 0.5) return null;
                const gap = n > 0 && y < BASE ? 2 : 0;
                y -= height;
                const last = series.slice(n + 1).every((later) => !later.values[i]);
                const r = last ? Math.min(4, width / 2, height) : 0;
                const [x, bottom, up] = [i * slot + (slot - width) / 2, y + height - gap, Math.max(height - gap, 1)];
                return <path key={s.name} fill={FILLS[n]} d={`M${x} ${bottom}v${-(up - r)}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}v${up - r}z`} />;
              })}
            </g>
          );
        })}
        <line x1="0" x2={W} y1={BASE} y2={BASE} stroke="#8a7a6d" />
        <text x="0" y={H - 5} fontSize="13" fill="#57483f">{labels[0]}</text>
        <text x={W} y={H - 5} fontSize="13" textAnchor="end" fill="#57483f">{labels.at(-1)}</text>
      </svg>
    </figure>
  );
}
