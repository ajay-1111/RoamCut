// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Funnel } from '@/components/funnel';
import { Messages } from '@/components/messages';
import { Empty, Heading, Labelled, Tag, Views } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { callApi } from '@/lib/api';
import { requirePortal } from '@/lib/auth';
import { day, money, say } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { answer, claimVenue, moveOffer, payCreator, setUpPayouts } from './actions';
import { OfferForm } from './offer-form';
import { Scanner } from './scanner';

export const metadata: Metadata = { title: 'Partner portal' };
const VIEWS = [{ view: 'today', label: 'Results' }, { view: 'offers', label: 'Offers' }, { view: 'scan', label: 'Scan a pass' }, { view: 'creators', label: 'Creators' }, { view: 'venues', label: 'Venues' }, { view: 'money', label: 'Payments' }];
type Search = { view?: string; days?: string; find?: string };

export default async function PartnerPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requirePortal('/partner');
  const { view = 'today', days = '7', find = '' } = await searchParams;
  const supabase = await createClient();
  const { data: partner } = await supabase.from('b2b_partners').select('*').eq('owner_id', me.id).order('created_at').limit(1).maybeSingle();
  if (!partner) return <><Heading title="Partner portal" /><Empty>This account has no business yet. Apply on the <Link href="/account" className="font-medium text-primary underline">Account page</Link>.</Empty></>;
  return (
    <>
      <Heading title={partner.business_name} art="ticket">{partner.verification !== 'VERIFIED' && <Tag>{partner.verification === 'PENDING' ? 'Waiting for approval' : 'Not approved'}</Tag>}</Heading>
      <Views base="/partner" now={view} items={VIEWS} />
      <Messages />
      {view === 'today' && <Results partner={partner.id} days={[7, 30, 90].includes(Number(days)) ? Number(days) : 7} />}
      {view === 'offers' && <Offers partner={partner.id} />}
      {view === 'scan' && <Scanner />}
      {view === 'creators' && <Creators partner={partner.id} />}
      {view === 'venues' && <Venues partner={partner.id} find={find} />}
      {view === 'money' && <Money me={me.id} />}
    </>
  );
}

/** From being seen on the map to walking in. */
async function Results({ partner, days }: { partner: string; days: number }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('partner_report', { partner, days });
  const r = data?.[0];
  if (!r) return <Empty>The report could not be loaded. Refresh to try again.</Empty>;
  const cards = [
    { icon: 'film' as const, name: 'Clips from your venues', value: String(r.clips), note: 'On the map now' },
    { icon: 'pass' as const, name: 'Earned from passes', value: money(Number(r.income_minor)), note: 'After RoamCut\'s fee' },
    { icon: 'deal' as const, name: 'Paid to creators', value: money(Number(r.deals_minor)), note: Number(r.deals_minor) && Number(r.used) ? `${money(Math.round(Number(r.deals_minor) / Number(r.used)))} for each pass used` : `Last ${days} days` },
  ];
  return (
    <>
      <div className="mb-5 flex flex-wrap gap-2">{[7, 30, 90].map((n) => <Button key={n} asChild size="sm" variant={n === days ? 'solid' : 'outline'}><Link href={`/partner?view=today&days=${n}`}>{`${n} days`}</Link></Button>)}</div>
      <div className="grid items-start gap-8 xl:grid-cols-[1.5fr_1fr]">
        <section><h2 className="mb-4 text-2xl">From the map to your door</h2>
          <Funnel steps={[{ name: 'Saw an offer', value: Number(r.seen) }, { name: 'Opened it', value: Number(r.opened) }, { name: 'Took a pass', value: Number(r.taken) }, { name: 'Used it', value: Number(r.used) }]} />
          <p className="mt-4 text-muted-foreground">Each person counts once per offer per day. Someone can take a pass without opening the offer first.</p>
        </section>
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">{cards.map((c, i) => <Card key={c.name} className="animate-rise"><CardTitle icon={c.icon}>{c.name}</CardTitle><p className="mt-1 text-3xl font-medium tracking-tight">{c.value}</p><p className="text-muted-foreground">{c.note}</p></Card>)}</div>
      </div>
    </>
  );
}

/** Describes an offer in one line. */
function about(o: Tables<'b2b_campaigns'>) {
  const parts = o.kind === 'CREATOR_SPONSORSHIP' ? [`Creator brief, ${money(o.budget_minor, o.currency)}`] : o.kind === 'DISCOUNT' ? [`${o.discount_pct}% off`] : [o.price_minor ? `Fast pass, ${money(o.price_minor, o.currency)}` : 'Free fast pass'];
  if (o.capacity) parts.push(`${o.capacity} a day`);
  if (o.ends_at) parts.push(`until ${day(o.ends_at)}`);
  return parts.join(', ');
}

/** The offer builder and everything already made. */
async function Offers({ partner }: { partner: string }) {
  const supabase = await createClient();
  const [{ data: offers }, { data: venues }] = await Promise.all([
    supabase.from('b2b_campaigns').select('*').eq('partner_id', partner).order('created_at', { ascending: false }),
    supabase.from('b2b_venues').select('id, spot_id').eq('partner_id', partner).eq('verification', 'VERIFIED'),
  ]);
  const { data: spots } = await supabase.from('spots').select('id, label').in('id', (venues ?? []).map((v) => v.spot_id));
  const named = (venues ?? []).map((v) => ({ id: v.id, name: spots?.find((s) => s.id === v.spot_id)?.label ?? 'Venue' }));
  const next = { DRAFT: [['LIVE', 'Put live'], ['DELETE', 'Delete']], LIVE: [['PAUSED', 'Pause'], ['ENDED', 'End']], PAUSED: [['LIVE', 'Put live'], ['ENDED', 'End']], ENDED: [] } as const;
  return (
    <div className="grid items-start gap-8 2xl:grid-cols-2">
      <OfferForm partner={partner} venues={named} />
      <section><h2 className="mb-3 text-2xl">Your offers</h2>
        {!offers?.length && <Empty art="ticket">Nothing yet. Your first offer appears on the map as soon as you put it live.</Empty>}
        <ul>{offers?.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
            <div className="min-w-0"><p className="font-medium">{o.title} <Tag strong={o.status === 'LIVE'}>{say(o.status)}</Tag></p><p className="text-muted-foreground">{about(o)}</p></div>
            <ActionForm action={moveOffer} className="flex flex-wrap gap-2"><input type="hidden" name="record" value={o.id} />{next[o.status].map(([to, label], i) => <Button key={to} size="sm" variant={i ? 'outline' : 'solid'} name="do" value={to}>{label}</Button>)}</ActionForm>
          </li>
        ))}</ul>
      </section>
    </div>
  );
}

const NETWORKS: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };

/** Creators who applied, and what to do next with each. */
async function Creators({ partner }: { partner: string }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('partner_applicants', { partner });
  if (!data?.length) return <Empty art="deal">No applications yet. Add a creator brief under Offers.</Empty>;
  return (
    <ul className="grid gap-4 xl:grid-cols-2">
      {data.map((a) => {
        const followers = Object.entries((a.followers ?? {}) as Record<string, number>);
        return (
          <li key={a.id} className="flex animate-rise flex-col gap-3 card rounded-lg p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-xl">{a.creator}</h2><p className="text-muted-foreground">{`${a.deal}, ${money(a.budget_minor, a.currency)}`}</p></div><Tag strong={a.status === 'APPLIED' || a.status === 'DELIVERED'}>{a.status === 'DELIVERED' ? 'Ready to review' : say(a.status)}</Tag></div>
            <p>{a.pitch}</p>
            {followers.length > 0 && <p className="text-muted-foreground">{`${followers.map(([n, c]) => `${NETWORKS[n] ?? say(n)} ${Number(c).toLocaleString('en-GB')}${a.checked.includes(n) ? ' (checked)' : ''}`).join(', ')}.${followers.some(([n]) => !a.checked.includes(n)) ? ' Counts not marked are the creator\'s own.' : ''}`}</p>}
            <div className="mt-auto flex flex-wrap gap-2">
              {a.handle && <Button asChild size="sm" variant="outline"><Link href={`/c/${a.handle}`} target="_blank">Media kit</Link></Button>}
              {a.delivery_url && <Button asChild size="sm" variant="outline"><a href={a.delivery_url} target="_blank" rel="noreferrer noopener">Watch the film</a></Button>}
              {a.status === 'APPLIED' && <ActionForm action={answer} className="flex flex-wrap gap-2"><input type="hidden" name="record" value={a.id} /><Button size="sm" variant="solid" name="answer" value="accept">Accept</Button><Button size="sm" variant="outline" name="answer" value="decline">Decline</Button></ActionForm>}
              {a.status === 'DELIVERED' && <ActionForm action={payCreator}><input type="hidden" name="record" value={a.id} /><Button size="sm">{`Pay ${money(a.budget_minor, a.currency)}`}</Button></ActionForm>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type Place = { source_id: string; name: string };
/** Venues this business runs or has asked to run. */
async function Venues({ partner, find }: { partner: string; find: string }) {
  const supabase = await createClient();
  const { data: venues } = await supabase.from('b2b_venues').select('*').eq('partner_id', partner).order('created_at');
  const { data: spots } = await supabase.from('spots').select('id, label').in('id', (venues ?? []).map((v) => v.spot_id));
  const found = find.trim().length > 1 ? await callApi<Place[]>(`/v1/places?words=${encodeURIComponent(find)}`) : null;
  return (
    <div className="grid items-start gap-8 xl:grid-cols-2">
      <section><h2 className="mb-3 text-2xl">Your venues</h2>
        {!venues?.length && <Empty art="pin">None yet. Find your place and send a claim.</Empty>}
        <ul>{venues?.map((v) => <li key={v.id} className="flex items-center justify-between gap-3 border-b py-4"><span className="font-medium">{spots?.find((s) => s.id === v.spot_id)?.label ?? 'Venue'}</span><Tag strong={v.verification === 'VERIFIED'}>{v.verification === 'VERIFIED' ? 'Approved' : v.verification === 'PENDING' ? 'Being checked' : 'Not approved'}</Tag></li>)}</ul>
      </section>
      <section><h2 className="mb-3 text-2xl">Claim a venue</h2>
        <form className="flex items-end gap-2"><input type="hidden" name="view" value="venues" /><Labelled label="Name and town" className="flex-1"><Input name="find" defaultValue={find} placeholder="Riverside Cafe, London" required minLength={2} /></Labelled><Button variant="solid">Search</Button></form>
        {found && !found.ok && <p role="alert" className="mt-4 rounded-3xl border-2 border-foreground p-4 font-medium">{found.message}</p>}
        {found?.ok && !found.data.length && <p className="mt-4 text-muted-foreground">Nothing found. If your place is missing, add it at openstreetmap.org, then search again the next day.</p>}
        <ul className="mt-3">{found?.ok && found.data.map((p) => <li key={p.source_id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3"><span className="min-w-0 flex-1">{p.name}</span><ActionForm action={claimVenue} className="grid gap-2"><input type="hidden" name="partner_id" value={partner} /><input type="hidden" name="place_id" value={p.source_id} /><Button size="sm" variant="outline">This is mine</Button></ActionForm></li>)}</ul>
        <p className="mt-4 text-[15px] text-muted-foreground">Place data © OpenStreetMap contributors.</p>
      </section>
    </div>
  );
}

/** Getting paid, and every payment in or out. */
async function Money({ me }: { me: string }) {
  const supabase = await createClient();
  const [{ data: payments }, payouts] = await Promise.all([
    supabase.from('payments').select('*').in('status', ['PAID', 'REFUNDED']).order('paid_at', { ascending: false }).limit(60),
    callApi<{ started: boolean; ready: boolean }>('/v1/payouts'),
  ]);
  const mine = (payments ?? []).filter((p) => p.payee_id === me || p.payer_id === me);
  return (
    <div className="grid items-start gap-8 xl:grid-cols-[1fr_1.4fr]">
      <section className="card rounded-lg p-6"><h2 className="text-2xl">Getting paid</h2>
        <p className="mt-2 text-muted-foreground">{!payouts.ok ? payouts.message : payouts.data.ready ? 'You are set up. Money from paid passes goes to your bank on your payout schedule.' : 'Set this up before you sell passes. Our payment provider checks who you are, and RoamCut never sees your bank details.'}</p>
        {payouts.ok && !payouts.data.ready && <ActionForm action={setUpPayouts} className="mt-4 grid gap-3"><Button className="justify-self-start">{payouts.data.started ? 'Finish setting up' : 'Set up getting paid'}</Button></ActionForm>}
      </section>
      <section><h2 className="mb-3 text-2xl">Payments</h2>
        {!mine.length && <Empty art="receipt">Payments appear here once they clear.</Empty>}
        <ul>{mine.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 border-b py-4"><span><b className="block font-medium">{p.description}</b><span className="text-muted-foreground">{`${p.paid_at ? day(p.paid_at) : ''}${p.status === 'REFUNDED' ? ', refunded' : ''}${p.payee_id === me && p.fee_minor ? `, fee ${money(p.fee_minor, p.currency)}` : ''}`}</span></span><b className="font-semibold">{p.payee_id === me ? money(p.amount_minor - p.fee_minor, p.currency) : `-${money(p.amount_minor, p.currency)}`}</b></li>)}</ul>
      </section>
    </div>
  );
}
