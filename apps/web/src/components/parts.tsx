// RoamCut. Author: Ajay Reddy Gopu
import type { ArtName } from '@roamcut/shared';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { Art } from '@/components/art';
import { cn } from '@/lib/utils';

/** Page heading with room for actions beside it. */
export function Heading({ title, art, children }: { title: string; art?: ArtName; children?: ReactNode }) {
  return (
    <div className="soft-fill mb-6 flex animate-rise items-center justify-between gap-4 overflow-hidden rounded-lg px-6 py-4 sm:px-8">
      <div className="flex min-w-0 flex-wrap items-center gap-3"><h1 className="text-3xl sm:text-4xl">{title}</h1>{children}</div>
      {art && <Art hidden name={art} className="-my-2 h-24 w-36 shrink-0 sm:h-28 sm:w-44" />}
    </div>
  );
}

/** Links that switch between views of one portal. */
export function Views({ base, now, items }: { base: string; now: string; items: { view: string; label: string }[] }) {
  return (
    <nav aria-label="Views" className="relative -mx-4 mb-7 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map((item) => (
        <Link key={item.view} href={`${base}?view=${item.view}`} aria-current={item.view === now ? 'page' : undefined}
          className={cn('flex h-11 shrink-0 items-center rounded-full bg-accent px-5 text-[15px] font-medium text-primary transition hover:bg-border active:scale-95', item.view === now && 'bg-chosen text-primary-foreground hover:bg-chosen')}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** A labelled control. */
export function Labelled({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return <label className={cn('flex min-w-0 flex-col gap-1.5 text-[15px] font-medium', className)}>{label}{children}{hint && <span className="font-normal text-muted-foreground">{hint}</span>}</label>;
}

/** A dropdown in the house style. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn('h-12 w-full rounded-full border border-input bg-card px-5 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', className)} {...props} />;
}

/** A box for longer writing. */
export function Area({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn('min-h-28 w-full rounded-3xl border border-input bg-card px-5 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring', className)} {...props} />;
}

/** A short label. `strong` is for what cannot wait. */
export function Tag({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return <span className={cn('inline-block whitespace-nowrap rounded-full bg-[#fbe3c8] px-3.5 py-1 text-[15px]', strong && 'bg-primary text-primary-foreground')}>{children}</span>;
}

/** What to show when a list is empty: a small drawing and one helpful line. */
export function Empty({ art = 'compass', children }: { art?: ArtName; children: ReactNode }) {
  return <div className="soft-fill flex animate-rise flex-wrap items-center gap-x-5 gap-y-2 rounded-lg p-5"><Art hidden name={art} className="h-24 w-36 shrink-0" /><p className="min-w-48 flex-1 text-muted-foreground">{children}</p></div>;
}

/** A table that scrolls inside itself on small screens. */
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[640px] text-left text-base [&_td]:border-b [&_td]:py-3.5 [&_td]:pr-4 [&_td]:align-middle [&_th]:border-b [&_th]:pb-3 [&_th]:pr-4 [&_th]:text-[15px] [&_th]:font-medium">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
