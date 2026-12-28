// RoamCut. Author: Ajay Reddy Gopu
import type { Json } from '@roamcut/database';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Area, Labelled } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase/server';
import { saveSetting } from './actions';

// Plain names for each setting. One without a name still appears, under its own key.
const NAMES: Record<string, string> = {
  'features.flags': 'Features', 'plans.matrix': 'Plans, prices and limits', 'payments.platform_fee_percent': 'Partner fee',
  'ai.free_tier_daily_requests': 'AI requests a day, free', 'ai.paid_daily_requests': 'AI requests a day, paid', 'ai.minimum_age': 'Youngest age for AI',
  'alerts.ai_daily_usd': 'AI spend alert', 'support.sla_minutes': 'Support deadlines', 'security.require_mfa_for_staff': 'Two-step sign-in for staff',
  'payroll.rules': 'Payroll rules', 'notifications.templates': 'Messages', 'auth.providers': 'Extra sign-in buttons', 'map.style': 'Map',
};
const FIELDS: Record<string, string> = {
  spot_camera: 'Camera and scripts', vibe_map: 'Live map', split_wallet: 'Bill splitting', wardrobe: 'Outfits', creator_deals: 'Brand deals',
  monthly_minor: 'Price a month, in pence', yearly_minor: 'Price a year, in pence', price_minor: 'Price, in pence', days: 'Lasts, in days',
  reels: 'Reels', reel_seconds: 'Longest reel, seconds', vlogs: 'Vlogs', vlog_seconds: 'Longest vlog, seconds', previews: 'Free previews', height: 'Picture height, 720 or 1080',
  directions: 'Films written for them', edits: 'Changes in words, -1 for no limit', edits_a_day: 'Most changes in one day',
  preview_seconds: 'Free opening, in seconds', retakes: 'Times one film can be made', keep_days: 'Days to keep films', extra_days: 'Days an extra lasts',
  plans: 'Plans', extras: 'Extras', count: 'How many', seconds: 'Longest, in seconds', format: 'Kind, REEL or VLOG', name: 'Name', FREE: 'Free', TRIP_PASS: 'Trip Pass', STARTER: 'Starter', CREATOR: 'Creator', STUDIO: 'Studio',
  phone_checkout: 'Sell plans inside the phone app', currency: 'Currency',
  P1: 'P1 critical, minutes', P2: 'P2 high, minutes', P3: 'P3 normal, minutes', P4: 'P4 low, minutes',
  title: 'Title', body: 'Message', channels: 'Sent by', confirm: 'Ask people to confirm', off: 'Off',
  timezone: 'Time zone', overtime_multiplier: 'Overtime rate, times normal pay', weekly_hours: 'Hours in a working week', paid_kinds: 'Hours that are paid',
  tax_year: 'Tax year', allowance_minor: 'Tax-free allowance, in pence', ni_monthly: 'National Insurance limits a month, in pence', ni_percent: 'National Insurance rates, %',
};
const ORDER = Object.keys(NAMES);
const heading = (key: string) => FIELDS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ');

/** Draws the right control for one saved value. Nested groups draw their own fields. */
function Control({ path, name, value }: { path: string; name: string; value: Json }) {
  if (typeof value === 'boolean') {
    return (
      <label className="flex min-h-12 items-center justify-between gap-4 border-b py-2 font-medium">
        {name}<input type="hidden" name={`${path}?`} value="1" />
        <input type="checkbox" name={path} defaultChecked={value} className="peer sr-only" />
        <span aria-hidden className="flex h-9 w-15 shrink-0 items-center rounded-full bg-input p-1 transition-colors after:size-7 after:rounded-full after:bg-card after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-6 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2" />
      </label>
    );
  }
  if (Array.isArray(value)) {
    // Lists of lists, such as tax bands, are too easy to break in a text box.
    if (value.some((v) => typeof v === 'object')) return null;
    return <Labelled label={name} hint="Separate with commas"><Input name={path} defaultValue={value.join(', ')} /></Labelled>;
  }
  if (value !== null && typeof value === 'object') {
    return (
      <fieldset className="col-span-full grid gap-3 card rounded-lg p-5 sm:grid-cols-2">
        <legend className="sr-only">{name}</legend>
        <p className="col-span-full font-medium">{name}</p>
        {Object.entries(value).map(([k, v]) => <Control key={k} path={`${path}.${k}`} name={heading(k)} value={v ?? null} />)}
      </fieldset>
    );
  }
  if (path.endsWith('.body')) return <Labelled label={name} className="col-span-full"><Area name={path} defaultValue={String(value ?? '')} className="min-h-20" /></Labelled>;
  return <Labelled label={name}><Input name={path} defaultValue={String(value ?? '')} inputMode={typeof value === 'number' ? 'decimal' : undefined} /></Labelled>;
}

/** Every setting that can change without a release. */
export async function SettingsView() {
  const supabase = await createClient();
  const { data } = await supabase.from('system_configs').select('*').neq('key', 'providers.selection');
  const rows = [...(data ?? [])].sort((a, b) => (ORDER.indexOf(a.key) + 100) % 100 - (ORDER.indexOf(b.key) + 100) % 100);
  return (
    <>
      <p className="mb-6 max-w-prose text-muted-foreground">Changes apply at once, and the audit log keeps the old value. To change AI models or payment companies, use <Link href="/connections" className="font-medium text-primary underline">Connections</Link>.</p>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {rows.map((row) => {
          const group = row.value !== null && typeof row.value === 'object' && !Array.isArray(row.value);
          const big = ['notifications.templates', 'payroll.rules', 'plans.matrix'].includes(row.key);
          return (
            <details key={row.key} open={!big} className={`rounded-lg border p-5 sm:p-6 ${big ? 'xl:col-span-2' : ''}`}>
              <summary className="cursor-pointer text-xl font-medium">{NAMES[row.key] ?? row.key}</summary>
              <p className="mb-4 mt-1 text-muted-foreground">{row.description}</p>
              <ActionForm action={saveSetting} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="key" value={row.key} />
                {group ? Object.entries(row.value as Record<string, Json>).map(([k, v]) => <Control key={k} path={k} name={row.key === 'notifications.templates' ? k.charAt(0).toUpperCase() + k.slice(1).replaceAll('_', ' ') : heading(k)} value={v} />) : <Control path="value" name={typeof row.value === 'boolean' ? 'On' : 'Value'} value={row.value} />}
                <Button variant="solid" className="col-span-full justify-self-start">Save</Button>
              </ActionForm>
            </details>
          );
        })}
      </div>
    </>
  );
}
