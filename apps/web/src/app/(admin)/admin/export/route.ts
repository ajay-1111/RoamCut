// RoamCut. Author: Ajay Reddy Gopu
import { requirePortal } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

/** The overview figures as a spreadsheet file, one row per day. */
export async function GET(request: Request) {
  await requirePortal('/admin');
  const days = Math.min(Math.max(Number(new URL(request.url).searchParams.get('days')) || 30, 1), 366);
  const last_day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const first = new Date(`${last_day}T12:00Z`);
  first.setUTCDate(first.getUTCDate() - days + 1);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('executive_days', { first_day: first.toISOString().slice(0, 10), last_day });
  if (error) return new Response('The figures could not be loaded.', { status: 500 });
  const lines = data.map((r) => [r.day, r.new_users, r.active_users, r.content, r.checkins, Number(r.b2c_minor) / 100, Number(r.b2b_minor) / 100, r.ai_calls, Number(r.ai_micros) / 1e6, r.incidents].join(','));
  const head = 'day,new_users,active_users,content,map_clips,plans_gbp,partner_fees_gbp,ai_requests,ai_spend_usd,incidents';
  return new Response([head, ...lines].join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="roamcut-${last_day}.csv"` },
  });
}
