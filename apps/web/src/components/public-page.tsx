// RoamCut. Author: Ajay Reddy Gopu
import type { ReactNode } from 'react';
import { Scene } from '@/components/scene';

/** The frame for pages that anyone with a link can open. */
export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <main className="soft-fill flex min-h-dvh flex-col items-center justify-center gap-5 p-4 sm:p-8">
      <span className="text-xl font-medium tracking-tight">RoamCut</span>
      <article className="w-full max-w-lg animate-rise overflow-hidden rounded-[2rem] bg-card">
        <Scene className="h-40 w-full sm:h-48" />
        <div className="flex flex-col gap-4 p-6 sm:p-8">{children}</div>
      </article>
    </main>
  );
}
