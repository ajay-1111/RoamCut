// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import type { IconName } from '@roamcut/shared';
import Link from 'next/link';
import { KeepFresh } from '@/components/action-form';
import { Bars } from '@/components/bars';
import { Latest } from '@/components/latest';
import { Heading, Table, Views } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { requirePortal } from '@/lib/auth';
import { day, money, say } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { callApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Audit, People } from './people';
import { SettingsView } from './settings';

export const metadata: Metadata = { title: 'Executive overview' };
const VIEWS = [{ view: 'overview', label: 'Overview' }, { view: 'people', label: 'People and roles' }, { view: 'settings', label: 'Settings' }, { view: 'audit', label: 'Audit log' }];
const RANGES = [7, 30, 90];

/** The last `count` days as dates in London. */
function range(count: number) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const first = new Date(`${today}T12:00Z`);
  first.setUTCDate(first.getUTCDate() - count + 1);
  return { first_day: first.toISOString().slice(0, 10), last_day: today };
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ view?: string; days?: string; find?: string }> }) {
  await requirePortal('/admin');
  const { view = 'overview', days = '30', find = '' } = await searchParams;
  const shown = VIEWS.find((v) => v.view === view) ?? VIEWS[0]!;
  return (
    <>
      <Heading title={shown.view === 'overview' ? 'Executive overview' : shown.label} art="compass" />
      <Views base="/admin" now={shown.view} items={VIEWS} />
      {shown.view === 'overview' && <Overview days={RANGES.includes(Number(days)) ? Number(days) : 30} />}
      {shown.view === 'people' && <People find={find} />}
      {shown.view === 'settings' && <SettingsView />}
      {shown.view === 'audit' && <Audit />}
    </>
  );
}

/** The figures, the charts, and what needs a decision. */
async function Overview({ days }: { days: number }) {
  const supabase = await createClient();
  const dates = range(days);
  const [{ data: rows, error }, { data: totals }] = await Promise.all([supabase.rpc('executive_days', dates), supabase.rpc('executive_now')]);
  const now = totals?.[0];
  if (error || !rows || !now) return <p role="alert" className="rounded-3xl border-2 border-foreground p-5 font-medium">The figures could not be loaded. Refresh to try again.</p>;

  // Ninety bars would be too thin to read, so long ranges are grouped by week.
  const size = days > 31 ? 7 : 1;
  const groups = Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
  const labels = groups.map((g) => (size === 1 ? day(g[0]!.day) : `Week of ${day(g[0]!.day)}`).replace(/ \d{4}$/, ''));
  const of = (key: 'b2c_minor' | 'b2b_minor' | 'active_users' | 'content' | 'ai_micros' | 'new_users') => groups.map((g) => g.reduce((sum, row) => sum + Number(row[key]), 0));
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const average = groups.map((g) => Math.round(g.reduce((n, row) => n + Number(row.active_users), 0) / g.length));
  const income = sum(of('b2c_minor')) + sum(of('b2b_minor'));
  // AI is billed in dollars, so the margin needs today's rate.
  const rate = await callApi<{ rate: string }>('/v1/rate?base=USD&quote=GBP');
  const aiPence = rate.ok ? Math.round((sum(of('ai_micros')) / 1e4) * Number(rate.data.rate)) : null;
  const cards = [
    { icon: 'money', name: 'Income', value: money(income), note: `Last ${days} days` },
    { icon: 'chart', name: 'Left after AI costs', value: aiPence === null ? 'Not known' : money(income - aiPence), note: aiPence === null ? 'No exchange rate right now' : `AI cost ${money(aiPence)}${income > 0 ? `, ${((aiPence / income) * 100).toFixed(1)}% of income` : ''}` },
    { icon: 'people', name: 'Users', value: Number(now.users).toLocaleString('en-GB'), note: `${sum(of('new_users'))} new` },
    { icon: 'clock', name: 'Active this month', value: Number(now.monthly_users).toLocaleString('en-GB'), note: `${Number(rows.at(-1)!.active_users)} today` },
    { icon: 'star', name: 'On a paid plan', value: Number(now.paying).toLocaleString('en-GB'), note: 'Starter, Creator, Studio and Trip Pass' },
    { icon: 'store', name: 'Partner businesses', value: Number(now.partners).toLocaleString('en-GB'), note: 'Checked and approved' },
    { icon: 'help', name: 'Open incidents', value: String(now.open_incidents), note: Number(now.late_incidents) ? `${now.late_incidents} past their deadline` : 'None late' },
    { icon: 'split', name: 'Payroll, last month', value: money(Number(now.payroll_minor)), note: 'Issued payslips, before deductions' },
  ] satisfies { icon: IconName; name: string; value: string; note: string }[];
  return (
    <>
      <KeepFresh seconds={60} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {RANGES.map((n) => <Link key={n} href={`/admin?days=${n}`} aria-current={n === days ? 'true' : undefined} className={cn('flex h-11 items-center rounded-full border border-input px-5 text-[15px] font-medium transition active:scale-95', n === days ? 'border-chosen bg-chosen text-primary-foreground' : 'hover:bg-accent')}>{`${n} days`}</Link>)}
        <Button asChild variant="outline" size="sm" className="ml-auto"><a href={`/admin/export?days=${days}`} download>Download CSV</a></Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card, i) => (
          <Card key={card.name} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <CardTitle icon={card.icon}>{card.name}</CardTitle>
            <p className="mt-2 text-4xl font-medium tracking-tight">{card.value}</p>
            <p className="mt-1 text-muted-foreground">{card.note}</p>
          </Card>
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Bars title="RoamCut income" total={money(income)} labels={labels} show="money" series={[{ name: 'Plans', values: of('b2c_minor') }, { name: 'Partner fees', values: of('b2b_minor') }]} />
        <Bars title="People using the app each day" total={`${Math.round(sum(rows.map((r) => Number(r.active_users))) / rows.length)} on average`} labels={labels} show="count" series={[{ name: 'People', values: average }]} />
        <Bars title="Clips and scripts made" total={sum(of('content')).toLocaleString('en-GB')} labels={labels} show="count" series={[{ name: 'Made', values: of('content') }]} />
        <Bars title="AI spend, US dollars" total={`$${(sum(of('ai_micros')) / 1e6).toFixed(2)}`} labels={labels} show="usd" series={[{ name: 'Spend', values: of('ai_micros') }]} />
      </div>
      <details className="mt-4 rounded-lg border p-5">
        <summary className="cursor-pointer font-medium">Show these figures as a table</summary>
        <div className="mt-4 max-h-96 overflow-auto">
          <Table head={['Day', 'New users', 'Active', 'Made', 'Plans', 'Partner fees', 'AI requests', 'AI spend']}>
            {[...rows].reverse().map((r) => <tr key={r.day}><td>{day(r.day)}</td><td>{r.new_users}</td><td>{r.active_users}</td><td>{r.content}</td><td>{money(Number(r.b2c_minor))}</td><td>{money(Number(r.b2b_minor))}</td><td>{r.ai_calls}</td><td>{`$${(Number(r.ai_micros) / 1e6).toFixed(2)}`}</td></tr>)}
          </Table>
        </div>
      </details>
      <p className="mt-4 text-muted-foreground">{`Plans: ${Object.entries(now.tiers as Record<string, number>).map(([tier, n]) => `${say(tier)} ${n}`).join(', ')}. Roles: ${Object.entries(now.roles as Record<string, number>).map(([role, n]) => `${say(role).replace('B2c', 'App').replace('B2b', 'Business').replace('Hr', 'HR')} ${n}`).join(', ')}.`}</p>
      <Latest />
    </>
  );
}
