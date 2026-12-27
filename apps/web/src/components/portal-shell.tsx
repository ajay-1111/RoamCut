// RoamCut. Author: Ajay Reddy Gopu
import type { IconName } from '@roamcut/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { signOut } from '@/app/actions';
import { Icon } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { menuFor, requirePortal, requireProfile } from '@/lib/auth';
import { cn } from '@/lib/utils';

const ICONS: Record<string, IconName> = { '/admin': 'chart', '/support': 'help', '/hr': 'people', '/work': 'clock', '/partner': 'store', '/connections': 'plug', '/account': 'me' };

/** Page frame: a side menu on wide screens that becomes a scrolling top bar on small ones. */
export async function PortalShell({ href, children }: { href: string; children: ReactNode }) {
  const profile = href === '/work' || href === '/account' ? await requireProfile() : await requirePortal(href);
  const menu = await menuFor(profile);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <header className="bg-card border-b flex flex-col gap-3 px-4 py-4 lg:border-r lg:border-b-0 lg:sticky lg:top-0 lg:h-dvh lg:gap-6 lg:px-4 lg:py-7">
        <div className="flex items-center justify-between px-2 lg:px-4">
          <span className="text-xl font-medium tracking-tight">RoamCut</span>
          <form action={signOut} className="lg:hidden">
            <Button variant="outline" size="sm">Sign out</Button>
          </form>
        </div>
        <nav aria-label="Portals" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
          {menu.map((portal) => (
            <Link
              key={portal.href}
              href={portal.href}
              aria-current={portal.href === href ? 'page' : undefined}
              className={cn(
                'flex h-12 shrink-0 items-center gap-3 rounded-full border border-transparent px-4 font-medium transition hover:bg-accent active:scale-95',
                portal.href === href && 'bg-accent',
              )}
            >
              <Icon name={ICONS[portal.href] ?? 'home'} />{portal.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col gap-3 px-2 lg:flex">
          <span className="truncate px-2 text-muted-foreground">{profile.display_name ?? 'Signed in'}</span>
          <form action={signOut}>
            <Button variant="outline" className="w-full">Sign out</Button>
          </form>
        </div>
      </header>
      <main className="min-w-0 px-4 py-6 sm:px-8 lg:px-10 lg:py-9">{children}</main>
    </div>
  );
}
