// RoamCut. Author: Ajay Reddy Gopu
import type { ReactNode } from 'react';
import { PortalShell } from '@/components/portal-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return <PortalShell href="/account">{children}</PortalShell>;
}
