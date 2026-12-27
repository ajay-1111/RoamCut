// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { planNames, planPoints, sayLength, type PlanMatrix, type Tier } from '@roamcut/shared';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Tag } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { day, money } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils';
import { buyPlan, stopPlan } from './actions';

const RENEWING: Tier[] = ['STARTER', 'CREATOR', 'STUDIO'];

/** Every plan side by side, what is left this month, and extras for members. */
export async function Plans({ profile, yearly }: { profile: Tables<'profiles'>; yearly: boolean }) {
  const supabase = await createClient();
  const [{ data: setting }, { data: allowance }, { data: renewal }] = await Promise.all([
    supabase.from('system_configs').select('value').eq('key', 'plans.matrix').maybeSingle(),
    supabase.rpc('film_allowance'),
    supabase.from('subscriptions').select('*').eq('user_id', profile.id).eq('active', true).maybeSingle(),
  ]);
  const matrix = setting?.value as unknown as PlanMatrix | undefined;
  const left = allowance?.[0];
  if (!matrix || !left) return null;
  const { tier } = left;
  const show = (minor: number) => money(minor, matrix.currency);
  return (
    <section className="animate-rise">
      <div className="card mb-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-lg p-6">
        <div><h2 className="text-2xl">{planNames[tier]}</h2><p className="text-muted-foreground">{`${left.ends_on && renewal ? 'Renews' : left.ends_on ? 'Ends' : 'Refills'} on ${day(left.ends_on && !renewal ? left.ends_on : left.ends_on && renewal && !renewal.yearly ? left.refills_on : left.ends_on ?? left.refills_on)}`}</p></div>
        <dl className="flex flex-wrap gap-6">
          {([['Reels left', left.reels_left, left.extra_reels], ['Vlogs left', left.vlogs_left, left.extra_vlogs], ['Previews left', left.previews_left, 0]] as const).map(([name, n, extra]) => (
            <div key={name}><dt className="text-muted-foreground">{name}</dt><dd className="text-3xl">{n}{extra > 0 && <span className="text-lg text-muted-foreground">{` and ${extra} extra`}</span>}</dd></div>
          ))}
        </dl>
        {renewal && <ActionForm action={stopPlan} className="grid gap-2"><Button variant="outline" size="sm">Stop renewing</Button></ActionForm>}
      </div>

      <nav aria-label="How often to pay" className="mb-4 flex gap-2">
        {[false, true].map((y) => <Link key={String(y)} href={y ? '/account?pay=yearly' : '/account'} scroll={false} aria-current={y === yearly ? 'true' : undefined} className={cn('flex min-h-11 items-center rounded-full px-5 font-medium transition', y === yearly ? 'bg-chosen text-primary-foreground' : 'bg-accent hover:bg-border')}>{y ? 'Yearly, 2 months free' : 'Monthly'}</Link>)}
      </nav>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {(['FREE', 'TRIP_PASS', ...RENEWING] as Tier[]).map((name) => {
          const plan = matrix.plans[name];
          const renews = RENEWING.includes(name);
          const price = renews ? (yearly ? plan.yearly_minor! : plan.monthly_minor!) : (plan.price_minor ?? 0);
          const bigger = renews && (RENEWING.indexOf(name) > RENEWING.indexOf(tier) || (name === tier && yearly && renewal && !renewal.yearly));
          return (
            <li key={name} className={cn('card flex flex-col gap-2 rounded-lg p-5', name === tier && 'outline-2 outline-ring')}>
              <h3 className="flex items-center justify-between gap-2 text-xl">{planNames[name]}{name === tier && <Tag strong>Yours</Tag>}</h3>
              <p className="text-2xl">{show(price)}<span className="text-base text-muted-foreground">{!price ? '' : !renews ? ` for ${plan.days} days` : yearly ? ' a year' : ' a month'}</span></p>
              <ul className="mb-3 grid gap-1 text-muted-foreground">{planPoints(plan).map((point) => <li key={point}>{point}</li>)}</ul>
              {(bigger || (name === 'TRIP_PASS' && tier === 'FREE')) && (
                <ActionForm action={buyPlan} className="mt-auto grid gap-2">
                  <input type="hidden" name="purpose" value={renews ? 'PLAN' : 'TRIP_PASS'} />
                  {renews && <input type="hidden" name="item" value={`${name}:${yearly ? 'YEARLY' : 'MONTHLY'}`} />}
                  <Button size="sm" className="px-3" variant={name === 'CREATOR' ? 'default' : 'solid'}>{name === tier ? 'Go yearly' : `Get ${planNames[name]}`}</Button>
                </ActionForm>
              )}
            </li>
          );
        })}
      </ul>
      {renewal && tier !== 'STUDIO' && <p className="mt-3 text-muted-foreground">When you move up, the time left on your old plan comes off the first payment.</p>}

      <h2 className="mt-8 mb-1 text-2xl">Need a few more?</h2>
      <p className="mb-4 text-muted-foreground">{tier === 'FREE' ? 'Extras are for people with a plan or a Trip Pass.' : `Extras last ${Math.round(matrix.extra_days / 30.4)} months and are used after your plan runs out.`}</p>
      <ul className="grid gap-4 sm:grid-cols-3">
        {Object.entries(matrix.extras).map(([item, extra]) => (
          <li key={item} className="card flex flex-wrap items-center justify-between gap-3 rounded-lg p-5">
            <div><h3 className="text-lg">{extra.name}</h3><p className="text-muted-foreground">{`${show(extra.price_minor)}, up to ${sayLength(extra.seconds)}${extra.count > 1 ? ' each' : ''}`}</p></div>
            {tier !== 'FREE' && <ActionForm action={buyPlan}><input type="hidden" name="purpose" value="EXTRA" /><input type="hidden" name="item" value={item} /><Button size="sm" variant="outline">Add</Button></ActionForm>}
          </li>
        ))}
      </ul>
    </section>
  );
}
