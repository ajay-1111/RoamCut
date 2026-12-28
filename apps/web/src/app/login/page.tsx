// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Art } from '@/components/art';
import { getProfile } from '@/lib/auth';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  if (await getProfile()) redirect('/');
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="bg-accent flex flex-col gap-5 p-6 lg:gap-8 lg:p-12">
        <span className="text-xl font-medium tracking-tight">RoamCut</span>
        <h1 className="animate-rise text-4xl leading-none sm:text-5xl lg:text-7xl">
          Roam somewhere.
          <br />
          Cut the film.
        </h1>
        <Art name="river" className="h-44 w-full animate-rise rounded-lg sm:h-64 lg:h-auto lg:min-h-0 lg:flex-1" />
      </section>
      <section className="mx-auto flex w-full max-w-md animate-rise flex-col justify-center gap-6 p-6">
        <div>
          <h2 className="text-3xl">Sign in</h2>
          <p className="mt-2 text-muted-foreground">For creators, businesses and staff.</p>
        </div>
        <LoginForm />
        <p className="text-muted-foreground"><Link className="underline" href="/terms">Terms and conditions</Link> and <Link className="underline" href="/privacy">privacy notice</Link></p>
      </section>
    </main>
  );
}
