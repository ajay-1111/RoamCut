// RoamCut. Author: Ajay Reddy Gopu
import { redirect } from 'next/navigation';
import { signOut } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { getProfile, portalsFor } from '@/lib/auth';

/** Sends each person to their portal. App-only accounts have none. */
export default async function Home() {
  const profile = await getProfile();
  if (!profile) redirect('/login');
  const [first] = portalsFor(profile.role);
  if (first) redirect(first.href);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl">This account uses the mobile app</h1>
      <p className="text-muted-foreground">
        The console is for partners and staff. If you should have access, ask an administrator to
        change your role.
      </p>
      <form action={signOut}>
        <Button variant="outline">Sign out</Button>
      </form>
    </main>
  );
}
