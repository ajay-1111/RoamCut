// RoamCut. Author: Ajay Reddy Gopu
// Runs the real migrations in an in-process Postgres (no Docker needed) and checks
// who can do what. Each test runs in a transaction that is rolled back.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';

const migrationsDir = new URL('../supabase/migrations/', import.meta.url);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const U = {
  alice: id(1), bob: id(2), partner: id(3), agent: id(4),
  hr: id(5), hr2: id(6), admin: id(7), worker: id(8), boss: id(9),
  teen: id(10), child: id(11), newcomer: id(12),
};
const E = { worker: id(101), boss: id(102), hr: id(103) };
const SPOT = id(201);
const PARTNER = id(301);
const VENUE = id(302);

let db;

before(async () => {
  db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await db.exec(readFileSync(new URL('./supabase-stub.sql', import.meta.url), 'utf8'));
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, migrationsDir), 'utf8'));
  }
  for (const [name, uid] of Object.entries(U)) {
    // Every sign-up claims to be an admin; the trigger must ignore that.
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
      uid, `${name}@example.test`, { display_name: name, role: 'SUPER_ADMIN' },
    ]);
  }
  await db.exec(`
    update public.profiles set role = 'B2B_PARTNER' where id = '${U.partner}';
    update public.profiles set role = 'SUPPORT_AGENT' where id = '${U.agent}';
    update public.profiles set role = 'HR_FINANCE_MANAGER' where id in ('${U.hr}', '${U.hr2}');
    update public.profiles set role = 'SUPER_ADMIN' where id = '${U.admin}';
    update public.profiles set birth_date = '1990-01-01' where id not in ('${U.teen}', '${U.child}', '${U.newcomer}');
    update public.profiles set birth_date = current_date - interval '17 years' where id = '${U.teen}';
    update public.profiles set birth_date = current_date - interval '12 years' where id = '${U.child}';
    insert into public.spots (id, google_place_id) values ('${SPOT}', 'test-place');
    insert into public.b2b_partners (id, owner_id, business_name, contact_email, verification)
      values ('${PARTNER}', '${U.partner}', 'Test Cafe', 'cafe@example.test', 'VERIFIED');
    insert into public.b2b_venues (id, partner_id, spot_id, verification)
      values ('${VENUE}', '${PARTNER}', '${SPOT}', 'VERIFIED');
    insert into public.employees (id, profile_id, employee_number, full_name, work_email, job_title,
                                  pay_basis, annual_salary_minor, started_on)
      values ('${E.boss}', '${U.boss}', 'E1', 'Boss', 'b@example.test', 'Lead', 'SALARIED', 6000000, '2026-01-01'),
             ('${E.hr}', '${U.hr}', 'E2', 'HR', 'h@example.test', 'HR', 'SALARIED', 4000000, '2026-01-01');
    insert into public.employees (id, profile_id, employee_number, full_name, work_email, job_title,
                                  manager_id, pay_basis, hourly_rate_minor, started_on)
      values ('${E.worker}', '${U.worker}', 'E3', 'Worker', 'w@example.test', 'Agent',
              '${E.boss}', 'HOURLY', 1500, '2026-01-01');
  `);
});
after(() => db?.close());

class Rollback extends Error {}

/** Runs `fn` in a transaction that is always rolled back. */
async function scenario(fn) {
  try {
    await db.transaction(async (tx) => {
      const as = async (uid, claims = {}) => {
        await tx.exec('reset role');
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
          uid ? JSON.stringify({ sub: uid, aal: 'aal1', ...claims }) : '',
        ]);
        await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
      };
      const server = async () => {
        await tx.exec('reset role');
        await tx.query(`select set_config('request.jwt.claims', '', true)`);
      };
      const q = async (sql, params) => (await tx.query(sql, params)).rows;
      const changed = async (sql, params) => (await tx.query(sql, params)).affectedRows;
      const denied = async (sql, pattern = /permission denied|row-level security|cannot be changed|Not allowed|append-only|locked|cannot be deleted/) => {
        await tx.exec('savepoint s');
        await assert.rejects(tx.query(sql), pattern, `should be refused: ${sql}`);
        await tx.exec('rollback to savepoint s');
      };
      await fn({ as, server, q, changed, denied });
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

test('every public table has RLS on, and only the closed tables have no policy', () =>
  scenario(async ({ q }) => {
    const off = await q(`select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r','p') and not relrowsecurity`);
    assert.deepEqual(off, []);
    const bare = await q(`select tablename from pg_tables t where schemaname = 'public'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)`);
    assert.deepEqual(bare.map((r) => r.tablename).sort(), ['activity_days', 'blocks', 'campaign_views', 'checkin_reports', 'direction_research', 'employee_pii', 'ended_subscriptions', 'family_codes']);
  }));

test('only the intended functions and tables are open to clients', () =>
  scenario(async ({ q }) => {
    const fns = await q(`select p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    assert.deepEqual(fns.map((r) => r.proname),
      ['acknowledge_notification', 'agree_to_terms', 'answer_application', 'apply_to_deal', 'bill_share',
        'can_use_location', 'check_second_step', 'claim_pass', 'consume_ai_request', 'create_family_code', 'deliver_deal', 'directions_left',
        'drop_push_token', 'edits_left', 'executive_days', 'executive_now', 'export_my_data', 'film_allowance', 'find_people',
        'get_employee_pii', 'join_family', 'live_checkins', 'live_offers', 'mark_active',
        'mark_notification_read', 'media_kit', 'my_team', 'open_deals', 'partner_applicants', 'partner_report',
        'record_offer_views', 'redeem_pass', 'report_checkin', 'save_push_token', 'set_birth_date', 'set_employee_pii',
        'start_payment', 'support_staff']);
    const open = await q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    assert.deepEqual(open.map((r) => r.proname), ['bill_share', 'check_second_step', 'media_kit']);
    const anon = await q(`select distinct table_name from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'`);
    assert.deepEqual(anon.map((r) => r.table_name), ['system_configs']);
  }));

test('signed-out visitors see public config only', () =>
  scenario(async ({ as, q, denied }) => {
    await as(null);
    const keys = (await q('select key from public.system_configs')).map((r) => r.key).sort();
    assert.deepEqual(keys, ['ai.free_tier_daily_requests', 'ai.paid_daily_requests', 'auth.providers', 'features.flags', 'map.style', 'plans.matrix']);
    await denied('select * from public.profiles');
  }));

test('sign-up metadata cannot grant a role', () =>
  scenario(async ({ q }) => {
    const [row] = await q('select role from public.profiles where id = $1', [U.alice]);
    assert.equal(row.role, 'B2C_USER');
  }));

test('users see only their own profile and cannot raise their role or tier', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.alice);
    assert.equal((await q('select id from public.profiles')).length, 1);
    assert.equal(await changed(`update public.profiles set display_name = 'Al' where id = '${U.alice}'`), 1);
    assert.equal(await changed(`update public.profiles set display_name = 'x' where id = '${U.bob}'`), 0);
    await denied(`update public.profiles set role = 'SUPER_ADMIN' where id = '${U.alice}'`);
    await denied(`update public.profiles set tier = 'STUDIO' where id = '${U.alice}'`);
  }));

test('SUPER_ADMIN can change roles and it is audited', () =>
  scenario(async ({ as, q, changed }) => {
    await as(U.admin);
    assert.equal(await changed(`update public.profiles set role = 'SUPPORT_AGENT' where id = '${U.bob}'`), 1);
    const [log] = await q(`select actor_id, old_data->>'role' as was, new_data->>'role' as now
      from public.audit_logs where table_name = 'profiles' and record_id = '${U.bob}'`);
    assert.deepEqual(log, { actor_id: U.admin, was: 'B2C_USER', now: 'SUPPORT_AGENT' });
  }));

test('the audit log cannot be altered, even by the server', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.alice);
    assert.equal((await q('select id from public.audit_logs')).length, 0);
    await as(U.admin);
    assert.ok((await q('select id from public.audit_logs')).length > 0);
    await denied('delete from public.audit_logs');
    await denied(`insert into public.audit_logs (action, table_name) values ('X', 'y')`);
    await server();
    await denied(`update public.audit_logs set action = 'X'`);
    await denied('delete from public.audit_logs');
    await denied('truncate public.audit_logs');
  }));

test('staff powers need two-factor once the switch is on', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    await q(`update public.system_configs set value = 'true' where key = 'security.require_mfa_for_staff'`);
    await as(U.admin);
    assert.equal((await q('select id from public.profiles')).length, 1);
    await as(U.admin, { aal: 'aal2' });
    assert.equal((await q('select id from public.profiles')).length, Object.keys(U).length);
  }));

test('private content stays private; public content is readable', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.alice);
    await q(`insert into public.content_items (title, visibility) values ('mine', 'PRIVATE'), ('shared', 'PUBLIC')`);
    await as(U.bob);
    assert.deepEqual(await q('select title from public.content_items'), [{ title: 'shared' }]);
    await denied(`insert into public.content_items (author_id, title) values ('${U.alice}', 'forged')`);
  }));

test('check-ins always expire after 12 hours', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    await file(q, 'v', U.alice);
    await as(U.alice);
    const [row] = await q(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds, expires_at)
      values ('${SPOT}', 'v', 5, now() + interval '1 year') returning (expires_at - created_at)::text as life`);
    assert.equal(row.life, '12:00:00');
    await denied(`update public.vibe_checkins set expires_at = now() + interval '1 year'`);
    await server();
    await q(`update public.vibe_checkins set expires_at = now() - interval '1 minute'`);
    assert.deepEqual(await q('select * from public.purge_expired_checkins() as key'), [{ key: 'v' }]);
  }));

test('split bills are visible to participants and editable by the owner', () =>
  scenario(async ({ as, q, changed }) => {
    await as(U.alice);
    const [bill] = await q(`insert into public.split_bills (title, currency, total_minor, settle_currency, fx_rate)
      values ('Dinner', 'EUR', 9000, 'GBP', 0.85) returning id`);
    await q(`insert into public.split_bill_participants (split_bill_id, user_id, name, share_minor)
      values ($1, $2, 'Bob', 4500)`, [bill.id, U.bob]);
    await as(U.bob);
    assert.equal((await q('select id from public.split_bills')).length, 1);
    assert.equal((await q('select id from public.split_bill_participants')).length, 1);
    assert.equal(await changed('update public.split_bills set total_minor = 1'), 0);
    assert.equal(await changed('update public.split_bill_participants set share_minor = 0'), 0);
    await as(U.partner);
    assert.equal((await q('select id from public.split_bills')).length, 0);
  }));

test('partners cannot verify themselves or advertise unverified venues', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.bob);
    const [p] = await q(`insert into public.b2b_partners (business_name, contact_email)
      values ('New Bar', 'n@example.test') returning id`);
    await denied(`update public.b2b_partners set verification = 'VERIFIED' where id = '${p.id}'`);
    await denied(`insert into public.b2b_partners (business_name, contact_email, verification)
      values ('X', 'x@example.test', 'VERIFIED')`);
    await denied(`insert into public.b2b_campaigns (partner_id, kind, title) values ('${p.id}', 'CREATOR_SPONSORSHIP', 'Ad')`);
    await denied(`insert into public.b2b_campaigns (partner_id, venue_id, kind, title)
      values ('${PARTNER}', '${VENUE}', 'SKIP_THE_LINE', 'Hijack')`);
    await as(U.partner);
    await denied(`update public.b2b_partners set business_name = 'Grand Hotel'`);
    await q(`insert into public.b2b_campaigns (partner_id, venue_id, kind, title, status)
      values ('${PARTNER}', '${VENUE}', 'SKIP_THE_LINE', 'Fast pass', 'LIVE'),
             ('${PARTNER}', '${VENUE}', 'SKIP_THE_LINE', 'Unreleased', 'DRAFT')`);
    await as(U.alice);
    assert.deepEqual(await q('select title from public.b2b_campaigns'), [{ title: 'Fast pass' }]);
    assert.equal((await q('select id from public.b2b_partners')).length, 0);
    await as(U.admin);
    assert.equal(await changed(`update public.b2b_partners set verification = 'VERIFIED' where id = '${p.id}'`), 1);
  }));

test('HR sees all payroll data but cannot edit their own', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.hr);
    assert.equal((await q('select id from public.employees')).length, 3);
    assert.equal(await changed(`update public.employees set hourly_rate_minor = 1600 where id = '${E.worker}'`), 1);
    assert.equal(await changed(`update public.employees set annual_salary_minor = 9900000 where id = '${E.hr}'`), 0);
    await denied(`insert into public.payslips (employee_id, period_start, period_end, pay_date, base_pay_minor)
      values ('${E.hr}', '2026-11-01', '2026-11-30', '2026-11-30', 999999)`);
    await as(U.hr2);
    assert.equal(await changed(`update public.employees set annual_salary_minor = 4100000 where id = '${E.hr}'`), 1);
    await as(U.agent);
    assert.equal((await q('select id from public.employees')).length, 0);
    await as(U.worker);
    assert.deepEqual(await q('select id from public.employees'), [{ id: E.worker }]);
    assert.equal(await changed('update public.employees set hourly_rate_minor = 99999'), 0);
  }));

test('payslips compute net pay, stay hidden until issued, then lock', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.hr);
    const [slip] = await q(`insert into public.payslips
      (employee_id, period_start, period_end, pay_date, base_pay_minor, overtime_minor,
       income_tax_minor, social_insurance_minor, pension_minor)
      values ('${E.worker}', '2026-11-01', '2026-11-30', '2026-11-30', 240000, 10000, 30000, 12000, 8000)
      returning id, gross_minor::int as gross, deductions_minor::int as deductions, net_minor::int as net`);
    assert.deepEqual([slip.gross, slip.deductions, slip.net], [250000, 50000, 200000]);
    await as(U.worker);
    assert.equal((await q('select id from public.payslips')).length, 0);
    await as(U.hr);
    await q(`update public.payslips set status = 'ISSUED' where id = $1`, [slip.id]);
    await denied(`update public.payslips set bonus_minor = 5 where id = '${slip.id}'`);
    await denied(`delete from public.payslips where id = '${slip.id}'`);
    assert.equal(await changed(`update public.payslips set pdf_r2_key = 'a.pdf' where id = '${slip.id}'`), 1);
    await denied(`update public.payslips set pdf_r2_key = 'b.pdf' where id = '${slip.id}'`);
    await as(U.worker);
    assert.equal((await q('select id from public.payslips')).length, 1);
    await as(U.boss);
    assert.equal((await q('select id from public.payslips')).length, 0);
    await as(U.hr);
    assert.equal(await changed(`update public.payslips set status = 'VOID' where id = '${slip.id}'`), 1);
  }));

test('hours are approved by a manager, never by the person who worked them', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.worker);
    const [entry] = await q(`insert into public.working_hours (employee_id, started_at, ended_at, break_minutes, status)
      values ('${E.worker}', '2026-11-02 09:00Z', '2026-11-02 17:30Z', 30, 'SUBMITTED') returning id, worked_minutes`);
    assert.equal(entry.worked_minutes, 480);
    await denied(`update public.working_hours set status = 'APPROVED'`);
    await denied(`insert into public.working_hours (employee_id, started_at, ended_at)
      values ('${E.worker}', '2026-11-02 12:00Z', '2026-11-02 13:00Z')`, /exclusion constraint/);
    await as(U.boss);
    assert.equal(await changed(`update public.working_hours set status = 'APPROVED', reviewed_by = '${U.alice}'`), 1);
    const [row] = await q('select reviewed_by from public.working_hours');
    assert.equal(row.reviewed_by, U.boss);
    await as(U.worker);
    assert.equal(await changed('update public.working_hours set break_minutes = 0'), 0);
    await as(U.hr);
    await q(`insert into public.working_hours (employee_id, started_at, ended_at, status)
      values ('${E.hr}', '2026-11-02 09:00Z', '2026-11-02 10:00Z', 'SUBMITTED')`);
    await denied(`update public.working_hours set status = 'APPROVED' where employee_id = '${E.hr}'`);
  }));

test('bank and national ID data is encrypted, restricted and logged', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.hr);
    await q(`select public.set_employee_pii('${E.worker}', 'QQ123456C', '00-00-00', '12345678')`);
    await denied('select * from public.employee_pii');
    await denied(`select public.set_employee_pii('${E.hr}', 'a', 'b', 'c')`);
    await server();
    const [raw] = await q(`select encode(national_id_enc, 'escape') as v from public.employee_pii`);
    assert.ok(raw.v.length > 0 && !raw.v.includes('QQ123456C'));
    await as(U.worker);
    const [mine] = await q(`select * from public.get_employee_pii('${E.worker}')`);
    assert.equal(mine.bank_account, '12345678');
    await denied(`select * from public.get_employee_pii('${E.boss}')`);
    await as(U.agent);
    await denied(`select * from public.get_employee_pii('${E.worker}')`);
    await as(U.admin);
    const logs = await q(`select action from public.audit_logs where table_name = 'employee_pii' order by id`);
    assert.deepEqual(logs.map((r) => r.action), ['PII_WRITE', 'PII_READ']);
  }));

test('incidents: users report, agents run them, internal notes stay internal', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.alice);
    await denied(`insert into public.incidents (category, title, severity) values ('BUG', 'Urgent!', 'P1')`);
    const [inc] = await q(`insert into public.incidents (category, title) values ('PAYMENT', 'Charged twice')
      returning id, severity, extract(epoch from sla_due_at - created_at)::int / 60 as sla`);
    assert.deepEqual([inc.severity, inc.sla], ['P4', 4320]);
    assert.equal(await changed(`update public.incidents set severity = 'P1'`), 0);
    await denied(`insert into public.incident_updates (incident_id, body, new_status) values ('${inc.id}', 'x', 'RESOLVED')`);
    await as(U.bob);
    assert.equal((await q('select id from public.incidents')).length, 0);
    await denied(`insert into public.incident_updates (incident_id, body) values ('${inc.id}', 'nosy')`);
    await as(U.agent);
    await q(`update public.incidents set severity = 'P1', assignee_id = '${U.agent}' where id = '${inc.id}'`);
    await q(`insert into public.incident_updates (incident_id, body, is_internal) values ('${inc.id}', 'secret', true)`);
    await q(`insert into public.incident_updates (incident_id, body, new_status) values ('${inc.id}', 'Refunded', 'RESOLVED')`);
    await q(`insert into public.incident_affected_users values ('${inc.id}', '${U.bob}')`);
    for (const uid of [U.alice, U.bob]) {
      await as(uid);
      assert.deepEqual(await q('select body from public.incident_updates'), [{ body: 'Refunded' }]);
      const [seen] = await q(`select status, resolved_at is not null as done,
        extract(epoch from sla_due_at - created_at)::int / 60 as sla from public.incidents`);
      assert.deepEqual(seen, { status: 'RESOLVED', done: true, sla: 60 });
    }
  }));

test('only the recipient can acknowledge a notification', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    const [n] = await q(`insert into public.notifications (user_id, title, body, requires_acknowledgement)
      values ('${U.alice}', 't', 'b', true) returning id`);
    await as(U.bob);
    assert.equal((await q('select id from public.notifications')).length, 0);
    await denied(`select public.acknowledge_notification('${n.id}')`, /not found/);
    await as(U.alice);
    await denied(`update public.notifications set acknowledged_at = '2020-01-01'`);
    await q('select public.acknowledge_notification($1)', [n.id]);
    const [row] = await q('select acknowledged_at = now() as stamped from public.notifications');
    assert.equal(row.stamped, true);
  }));

test('only SUPER_ADMIN changes configuration', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.hr);
    assert.equal(await changed(`update public.system_configs set value = '1'`), 0);
    await denied(`insert into public.system_configs (key, value) values ('x', '1')`);
    await as(U.admin);
    assert.equal(await changed(`update public.system_configs set value = '20' where key = 'ai.free_tier_daily_requests'`), 1);
    const [log] = await q(`select actor_id, new_data->>'value' as v from public.audit_logs
      where record_id = 'ai.free_tier_daily_requests' and action = 'UPDATE'`);
    assert.deepEqual(log, { actor_id: U.admin, v: '20' });
  }));

test('deleting an account removes personal data but keeps payroll and audit records', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    await file(q, 'w', U.worker, 'wardrobe');
    await as(U.worker);
    await q(`insert into public.wardrobe_items (image_key) values ('w')`);
    await q(`insert into public.working_hours (employee_id, started_at, ended_at, status)
      values ('${E.worker}', '2026-11-02 09:00Z', '2026-11-02 10:00Z', 'SUBMITTED')`);
    await as(U.boss);
    await q(`update public.working_hours set status = 'APPROVED'`);
    await server();
    await q(`delete from auth.users where id in ('${U.worker}', '${U.boss}')`);
    assert.equal((await q('select id from public.wardrobe_items')).length, 0);
    assert.deepEqual(await q(`select profile_id from public.employees where id = '${E.worker}'`), [{ profile_id: null }]);
    assert.deepEqual(await q('select reviewed_by from public.working_hours'), [{ reviewed_by: U.boss }]);
  }));

test('live map posts are delayed and anonymous unless the author says otherwise', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    await file(q, 'later', U.alice);
    await file(q, 'named', U.alice);
    await as(U.alice);
    await q(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds, visible_at)
      values ('${SPOT}', 'later', 5, now() - interval '1 day')`);
    await q(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds, share_now, show_name)
      values ('${SPOT}', 'named', 5, true, true)`);
    await as(U.bob);
    assert.equal((await q('select id from public.vibe_checkins')).length, 0, 'user ids stay hidden');
    const see = 'select video_key, display_name, is_mine from public.live_checkins() order by video_key';
    assert.deepEqual(await q(see), [{ video_key: 'named', display_name: 'alice', is_mine: false }]);
    await server();
    await q(`update public.vibe_checkins set visible_at = now() where video_key = 'later'`);
    await as(U.bob);
    assert.deepEqual((await q(see))[0], { video_key: 'later', display_name: null, is_mine: false });
    await as(U.newcomer);
    assert.equal((await q(see)).length, 0, 'accounts without an age see nothing');
  }));

test('16 and 17 year olds stay private and off the live map', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.teen);
    await q(`insert into public.content_items (title) values ('mine')`);
    await denied(`update public.content_items set visibility = 'PUBLIC'`);
    await denied(`insert into public.content_items (title, visibility) values ('x', 'PUBLIC')`);
    await denied(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds) values ('${SPOT}', 'v', 5)`);
    await denied(`insert into public.b2b_partners (business_name, contact_email) values ('X', 'x@example.test')`);
    await denied('select public.create_family_code()', /Only an adult/);
    const [row] = await q('select public.can_use_location() as ok');
    assert.equal(row.ok, true);
  }));

test('a child needs a guardian, who controls location and can be seen doing so', () =>
  scenario(async ({ as, q, changed, denied }) => {
    await as(U.child);
    await denied(`insert into public.content_items (title) values ('x')`);
    await denied('select public.consume_ai_request()', /Finish setting up/);
    await as(U.alice);
    const [{ code }] = await q('select public.create_family_code() as code');
    assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
    await denied('select * from public.family_codes');
    await as(U.child);
    await denied(`select public.join_family('WRONGCODE2')`, /wrong or has expired/);
    await q('select public.join_family($1)', [code.toLowerCase()]);
    await q(`insert into public.content_items (title) values ('ok')`);
    await denied(`insert into public.split_bills (title, currency, total_minor, settle_currency) values ('x', 'GBP', 1, 'GBP')`);
    assert.equal((await q('select public.can_use_location() as ok'))[0].ok, false);
    assert.equal(await changed('update public.family_controls set camera_location = true'), 0);
    await as(U.bob);
    assert.equal(await changed('update public.family_controls set camera_location = true'), 0);
    await as(U.alice);
    assert.equal(await changed('update public.family_controls set camera_location = true'), 1);
    assert.equal((await q('select id from public.profiles')).length, 2);
    assert.equal((await q('select id from public.content_items')).length, 0, 'clips stay private');
    await as(U.child);
    assert.equal((await q('select public.can_use_location() as ok'))[0].ok, true);
    assert.equal((await q('select camera_location from public.family_controls'))[0].camera_location, true);
    await denied(`select public.join_family('${code}')`, /does not need/);
  }));

test('a birth date can be set once and never edited', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.newcomer);
    await denied(`update public.profiles set birth_date = '1990-01-01'`);
    await denied(`select public.set_birth_date(current_date + 1)`, /real date/);
    const [row] = await q(`select public.set_birth_date((current_date - interval '10 years')::date) as next`);
    assert.equal(row.next, 'NEEDS_GUARDIAN');
    await denied(`select public.set_birth_date('1990-01-01')`, /already set/);
  }));

test('the daily AI allowance is enforced per person', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    await q(`update public.system_configs set value = '2' where key = 'ai.free_tier_daily_requests'`);
    await as(U.alice);
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 1);
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 0);
    await denied('select public.consume_ai_request()', /limit reached/);
    await denied('update public.ai_usage set used = 0');
    await as(U.bob);
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 1);
  }));

/** Adds a stored file for someone, as the server does after an upload. */
const file = (q, key, owner, kind = 'checkin') =>
  q('insert into public.files (key, owner_id, kind) values ($1, $2, $3)', [key, owner, kind]);

/** Adds a live offer at the test venue. */
const offer = async (q, extra = {}) => {
  const o = { kind: 'SKIP_THE_LINE', venue: VENUE, price: null, capacity: null, budget: null, pct: null, ...extra };
  const [row] = await q(`insert into public.b2b_campaigns
    (partner_id, venue_id, kind, title, price_minor, capacity, budget_minor, discount_pct, status)
    values ($1, $2, $3, 'Skip the queue', $4, $5, $6, $7, 'LIVE') returning id`,
  [PARTNER, o.venue, o.kind, o.price, o.capacity, o.budget, o.pct]);
  return row.id;
};

test('nobody can attach a file that is not theirs', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    await file(q, 'checkin/a', U.alice);
    await as(U.bob);
    await denied(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds) values ('${SPOT}', 'checkin/a', 5)`);
    await denied(`insert into public.wardrobe_items (image_key) values ('checkin/a')`);
    await denied(`insert into public.content_items (video_key) values ('checkin/a')`);
    assert.equal((await q('select key from public.files')).length, 0);
    await denied(`insert into public.files (key, owner_id, kind) values ('x', '${U.bob}', 'clip')`);
  }));

test('a free pass is limited, works once and only at its own venue', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    const id = await offer(q, { capacity: 1 });
    await as(U.alice);
    assert.equal(Number((await q('select left_today from public.live_offers()'))[0].left_today), 1);
    await q('select public.claim_pass($1)', [id]);
    await denied(`select public.claim_pass('${id}')`, /already have this pass/);
    await as(U.bob);
    await denied(`select public.claim_pass('${id}')`, /all gone/);
    assert.equal((await q('select id from public.passes')).length, 0, 'passes are private');
    await as(U.alice);
    const [{ code }] = await q('select code from public.passes');
    await denied(`select * from public.redeem_pass('${code}')`, /not one of your passes/);
    await as(U.partner);
    const spaced = `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}`;
    assert.equal((await q('select holder from public.redeem_pass($1)', [spaced]))[0].holder, 'alice');
    await denied(`select * from public.redeem_pass('${code}')`, /Already used/);
  }));

test('a paid pass unlocks only when the money arrives, and is refunded cleanly', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    const id = await offer(q, { price: 500 });
    await as(U.alice);
    await denied(`select public.claim_pass('${id}')`, /needs a payment/);
    const [{ pay }] = await q(`select public.start_payment('FAST_PASS', $1) as pay`, [id]);
    assert.equal((await q(`select public.start_payment('FAST_PASS', $1) as pay`, [id]))[0].pay, pay, 'the same page is reused');
    const [row] = await q('select amount_minor::int, fee_minor::int, payee_id, status from public.payments');
    assert.deepEqual(row, { amount_minor: 500, fee_minor: 50, payee_id: U.partner, status: 'PENDING' });
    assert.equal((await q('select status from public.passes'))[0].status, 'PENDING');
    await denied(`select public.settle_payment('${pay}')`);
    await denied(`update public.payments set status = 'PAID'`);
    await server();
    assert.equal((await q('select public.settle_payment($1) as ok', [pay]))[0].ok, true);
    assert.equal((await q('select public.settle_payment($1) as ok', [pay]))[0].ok, false, 'twice is harmless');
    assert.equal((await q('select status from public.passes'))[0].status, 'ACTIVE');
    const told = await q(`select user_id, title from public.notifications order by title`);
    assert.deepEqual(told.map((r) => r.title), ['GBP 4.50 is on its way', 'You paid GBP 5.00']);
    await q('select public.refund_payment($1)', [pay]);
    assert.equal((await q('select status from public.passes'))[0].status, 'CANCELLED');
  }));

test('plans: prices come from settings, upgrades credit unused time, and a Trip Pass runs out', () =>
  scenario(async ({ as, server, q, denied }) => {
    const buy = (item) => `select public.start_payment('PLAN', null, '${item}') as pay`;
    const settle = async (pay, sub) => {
      await server();
      await q(`update public.payments set provider = 'stripe', provider_id = $2 where id = $1`, [pay, `cs_${sub}`]);
      await q('select public.settle_payment($1, $2)', [pay, sub]);
      await as(U.alice);
    };
    await as(U.alice);
    await denied(buy('FREE:MONTHLY'), /Choose a plan/);
    await denied(buy('STUDIO'), /Choose a plan/);
    await denied(`select public.start_payment('EXTRA', null, 'VLOG_1')`, /people with a plan/);
    const [{ pay }] = await q(buy('STARTER:MONTHLY'));
    assert.equal(Number((await q('select amount_minor from public.payments'))[0].amount_minor), 199);
    await settle(pay, 'sub_1');
    assert.equal((await q('select tier from public.profiles'))[0].tier, 'STARTER');
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 99);
    await denied(buy('STARTER:MONTHLY'), /already have/);
    await denied(`select public.start_payment('TRIP_PASS')`, /without a plan/);

    // Nothing of the first month is used yet, so all of it comes off the upgrade.
    const [{ pay: up }] = await q(buy('CREATOR:MONTHLY'));
    const [row] = await q('select amount_minor::int, renews_minor::int from public.payments where id = $1', [up]);
    assert.deepEqual(row, { amount_minor: 300, renews_minor: 499 });
    await settle(up, 'sub_2');
    assert.equal((await q('select tier from public.profiles'))[0].tier, 'CREATOR');
    await denied(buy('STARTER:YEARLY'), /Stop your plan/);
    await server();
    assert.deepEqual((await q('select subscription_id from public.ended_subscriptions')).map((r) => r.subscription_id), ['sub_1']);
    await q(`select public.end_subscription('sub_1')`);
    assert.equal((await q('select active from public.subscriptions'))[0].active, true, 'the new plan carries on');

    for (let i = 0; i < 2; i += 1) await q(`select public.renew_subscription('sub_2', 'in_1', 499, 'gbp')`);
    assert.equal((await q(`select id from public.payments where status = 'PAID'`)).length, 3, 'a repeated event counts once');
    await q(`select public.end_subscription('sub_2')`);
    await q(`update public.profiles set tier_expires_at = now() - interval '1 minute' where id = '${U.alice}'`);
    await as(U.alice);
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 8, 'back on the free allowance');
    const [{ pay: trip }] = await q(`select public.start_payment('TRIP_PASS') as pay`);
    await settle(trip, null);
    const [p] = await q(`select tier, tier_expires_at > now() + interval '13 days' as ok from public.profiles where id = '${U.alice}'`);
    assert.deepEqual(p, { tier: 'TRIP_PASS', ok: true });
    await as(U.child);
    await denied(buy('STUDIO:YEARLY'), /under 16s/);
  }));

test('a yearly plan lasts a year, and credit never exceeds the new price', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.alice);
    const [{ pay }] = await q(`select public.start_payment('PLAN', null, 'STARTER:YEARLY') as pay`);
    await server();
    await q(`update public.payments set provider = 'stripe', provider_id = 'cs_1'`);
    await q(`select public.settle_payment($1, 'sub_1')`, [pay]);
    await as(U.alice);
    assert.equal((await q(`select tier_expires_at > now() + interval '1 year' as ok from public.profiles`))[0].ok, true);
    await denied(`select public.start_payment('PLAN', null, 'CREATOR:MONTHLY')`, /Choose the yearly price/);
    await q(`select public.start_payment('PLAN', null, 'CREATOR:YEARLY')`);
    assert.equal(Number((await q(`select amount_minor from public.payments where status = 'PENDING'`))[0].amount_minor), 3000);
  }));

test('films: limits follow the plan, extras fill in, and a failure costs nothing', () =>
  scenario(async ({ as, server, q, denied }) => {
    const make = (seconds, { film = null, kind = 'REEL', preview = false } = {}) =>
      `select public.queue_film('${U.alice}', ${film ? `'${film}'` : 'null'}, 'Trip', '${kind}', '{"scenes": [{"key": "clip/a.mp4"}]}', ${seconds}, ${preview}) as id`;
    const done = async (film, trouble = null) => {
      await q('select * from public.claim_film()');
      await q('select public.finish_film($1, $2, 9.5, $3)', [film, trouble ? null : 'film/x.mp4', trouble]);
    };
    const left = async () => {
      await as(U.alice);
      const [row] = await q('select reels_left, vlogs_left, previews_left, extra_vlogs from public.film_allowance()');
      await server();
      return row;
    };
    await as(U.alice);
    await denied(make(10));
    await denied(`insert into public.films (owner_id, title, format, design, preview) values ('${U.alice}', 'x', 'REEL', '{}', false)`);
    await server();
    const [{ id: preview }] = await q(make(200, { kind: 'VLOG', preview: true }));
    await done(preview);
    assert.deepEqual(await left(), { reels_left: 3, vlogs_left: 0, previews_left: 9, extra_vlogs: 0 });
    await denied(make(15.5), /up to 15 seconds/);
    await denied(make(60, { kind: 'VLOG' }), /not part of your plan/);

    const [{ id: first }] = await q(make(12));
    await denied(make(12, { film: first }), /still being made/);
    await done(first, 'A clip could not be read.');
    assert.equal((await left()).reels_left, 3, 'a failure gives the reel back');
    await q(make(12, { film: first }));
    await done(first);
    for (let i = 0; i < 2; i += 1) { await q(make(14, { film: first })); await done(first); }
    assert.equal((await left()).reels_left, 2, 'changes to a finished film are included');
    await q(make(14, { film: first }));
    await done(first);
    assert.equal((await left()).reels_left, 1, 'a fourth version counts as another reel');
    const [{ id: last }] = await q(make(5));
    await done(last);
    await denied(make(5), /all the reels/);
    await as(U.alice);
    assert.equal((await q('select id from public.films')).length, 3);
    await q('delete from public.films');
    assert.equal((await left()).reels_left, 0, 'deleting a film does not refill the plan');

    await q(`update public.profiles set tier = 'STUDIO', plan_started_at = now() where id = '${U.alice}'`);
    assert.equal((await left()).vlogs_left, 2);
    for (let i = 0; i < 2; i += 1) { const [{ id: v }] = await q(make(420, { kind: 'VLOG' })); await done(v); }
    await denied(make(420, { kind: 'VLOG' }), /all the vlogs/);
    await as(U.alice);
    const [{ pay }] = await q(`select public.start_payment('EXTRA', null, 'VLOG_1') as pay`);
    await server();
    await q('select public.settle_payment($1)', [pay]);
    assert.equal((await left()).extra_vlogs, 1);
    await q(make(420, { kind: 'VLOG' }));
    assert.equal((await left()).extra_vlogs, 0);
    await as(U.bob);
    assert.equal((await q('select id from public.films')).length, 0);
  }));

test('film plans: a monthly allowance, private, and a failure costs nothing', () =>
  scenario(async ({ as, server, q, denied }) => {
    const ask = `select public.queue_direction('${U.alice}', '{"kind": "facts"}') as id`;
    const finish = async (trouble = null) => {
      const [job] = await q('select * from public.claim_direction()');
      await q('select public.finish_direction($1, $2, $3)', [job.id, trouble ? null : { title: 'Eye', design: { scenes: [{ key: 'photo/eye.jpg', extras: [{ key: 'photo/second.jpg' }] }] } }, trouble]);
    };
    const left = async () => {
      await as(U.alice);
      const [row] = await q('select public.directions_left() as n');
      await server();
      return row.n;
    };
    await as(U.alice);
    await denied(ask);
    await denied(`insert into public.directions (owner_id, brief) values ('${U.alice}', '{}')`);
    await server();
    await q(ask);
    await denied(ask, /still writing your last film/);
    await finish('No pictures.');
    assert.equal(await left(), 3);
    for (let i = 0; i < 3; i += 1) { await q(ask); await finish(); }
    await denied(ask, /used all the films we write/);
    await as(U.alice);
    assert.equal((await q('select id from public.directions')).length, 4);
    await denied('delete from public.directions');
    assert.equal((await q('select public.export_my_data() as x'))[0].x.directions.length, 4);
    await as(U.bob);
    assert.equal((await q('select id from public.directions')).length, 0);

    await server();
    await q(`insert into public.files (key, owner_id, kind, credit, created_at) values
      ('photo/eye.jpg', '${U.alice}', 'photo', 'Al, CC BY 2.0', now() - interval '3 days'),
      ('photo/second.jpg', '${U.alice}', 'photo', '', now() - interval '3 days'),
      ('photo/spare.jpg', '${U.alice}', 'photo', '', now() - interval '3 days'),
      ('thumbnail/old.jpg', '${U.alice}', 'thumbnail', '', now() - interval '31 days')`);
    assert.deepEqual((await q('select public.unused_files() as key')).map((r) => r.key).sort(), ['photo/spare.jpg', 'thumbnail/old.jpg']);
    await q(`update public.profiles set tier = 'STUDIO', plan_started_at = now() where id = '${U.alice}'`);
    assert.equal(await left(), 27, 'moving up adds the rest of the larger allowance');
  }));

test('allowances refill every month, and clips in a film are kept', () =>
  scenario(async ({ server, q, as }) => {
    await server();
    await q(`update public.profiles set tier = 'STUDIO', plan_started_at = now() - interval '5 weeks' where id = '${U.alice}'`);
    await q(`insert into public.film_uses (owner_id, format, paid_by, created_at) values
      ('${U.alice}', 'VLOG', 'PLAN', now() - interval '20 days'), ('${U.alice}', 'VLOG', 'PLAN', now())`);
    await as(U.alice);
    assert.equal((await q('select vlogs_left from public.film_allowance()'))[0].vlogs_left, 1);
    await server();
    await q(`insert into public.files (key, owner_id, kind, created_at) values
      ('clip/used.mp4', '${U.alice}', 'clip', now() - interval '5 days'), ('clip/spare.mp4', '${U.alice}', 'clip', now() - interval '5 days'),
      ('film/old.mp4', '${U.alice}', 'film', now() - interval '31 days')`);
    await q(`insert into public.films (owner_id, title, format, design, preview, film_key)
      values ('${U.alice}', 'x', 'REEL', '{"scenes": [{"key": "clip/used.mp4"}]}', false, 'film/old.mp4')`);
    assert.deepEqual((await q('select * from public.unused_files() k')).map((r) => r.k).sort(), ['clip/spare.mp4', 'film/old.mp4']);
  }));

test('a friend pays a bill share from a link and sees nothing else', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.alice);
    const [bill] = await q(`insert into public.split_bills (title, currency, total_minor, settle_currency)
      values ('Dinner', 'GBP', 1000, 'GBP') returning id`);
    await q(`insert into public.split_bill_participants (split_bill_id, user_id, name, share_minor)
      values ($1, $2, 'You', 500), ($1, null, 'Tom', 500)`, [bill.id, U.alice]);
    const [{ pay_token: token }] = await q(`select pay_token from public.split_bill_participants where name = 'Tom'`);
    await as(null);
    const [share] = await q('select title, owner_name, amount_minor::int, paid from public.bill_share($1)', [token]);
    assert.deepEqual(share, { title: 'Dinner', owner_name: 'alice', amount_minor: 500, paid: false });
    assert.equal((await q('select * from public.bill_share($1)', [id(999)])).length, 0);
    await denied(`select public.start_bill_payment('${token}')`);
    await server();
    const [{ pay }] = await q('select public.start_bill_payment($1) as pay', [token]);
    assert.equal((await q('select public.start_bill_payment($1) as pay', [token]))[0].pay, pay);
    await q('select public.settle_payment($1)', [pay]);
    assert.equal((await q('select status from public.split_bills'))[0].status, 'SETTLED');
    await denied(`select public.start_bill_payment('${token}')`, /already paid/);
  }));

test('a brand deal runs from application to payment', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    const deal = await offer(q, { kind: 'CREATOR_SPONSORSHIP', venue: null, budget: 15000 });
    await as(U.teen);
    await denied(`select public.apply_to_deal('${deal}', 'Me')`, /over 18s/);
    assert.equal((await q('select * from public.open_deals()')).length, 0);
    await as(U.alice);
    const [{ app }] = await q(`select public.apply_to_deal($1, 'I film cafes') as app`, [deal]);
    await denied(`select public.deliver_deal('${app}', 'https://x.test/v')`, /not waiting/);
    await denied(`select public.answer_application('${app}', true)`, /already answered/);
    await as(U.partner);
    const [seen] = await q('select creator, handle, pitch from public.partner_applicants($1)', [PARTNER]);
    assert.deepEqual(seen, { creator: 'alice', handle: null, pitch: 'I film cafes' });
    await q('select public.answer_application($1, true)', [app]);
    await denied(`select public.start_payment('DEAL', '${app}')`, /not ready to pay/);
    await as(U.bob);
    assert.equal((await q('select * from public.partner_applicants($1)', [PARTNER])).length, 0);
    await as(U.alice);
    await q(`select public.deliver_deal($1, 'https://x.test/v')`, [app]);
    await as(U.partner);
    const [{ pay }] = await q(`select public.start_payment('DEAL', $1) as pay`, [app]);
    await server();
    await q('select public.settle_payment($1)', [pay]);
    await as(U.alice);
    assert.equal((await q('select application_status from public.open_deals()'))[0].application_status, 'PAID');
    const titles = (await q('select title from public.notifications')).map((r) => r.title).sort();
    assert.deepEqual(titles, ['GBP 135.00 is on its way', 'You got it: Skip the queue']);
  }));

test('views are counted once per person per day, and only the owner sees the report', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    const id = await offer(q);
    for (const who of [U.alice, U.bob]) {
      await as(who);
      await q('select public.record_offer_views(array[$1]::uuid[])', [id]);
      await q('select public.record_offer_views(array[$1]::uuid[])', [id]);
    }
    await q('select public.record_offer_views(array[$1]::uuid[], true)', [id]);
    await q('select public.claim_pass($1)', [id]);
    const report = 'select seen::int, opened::int, taken::int, used::int from public.partner_report($1)';
    assert.deepEqual((await q(report, [PARTNER]))[0], { seen: 0, opened: 0, taken: 0, used: 0 });
    await as(U.partner);
    assert.deepEqual((await q(report, [PARTNER]))[0], { seen: 2, opened: 1, taken: 1, used: 0 });
  }));

test('approving a business opens the partner portal to its owner', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.alice);
    const [b] = await q(`insert into public.b2b_partners (business_name, contact_email)
      values ('Harbour Books', 'a@example.test') returning id`);
    await denied(`update public.b2b_partners set verification = 'VERIFIED' where id = '${b.id}'`);
    await as(U.admin);
    await q(`update public.b2b_partners set verification = 'VERIFIED' where id = $1`, [b.id]);
    await as(U.alice);
    assert.equal((await q('select role from public.profiles'))[0].role, 'B2B_PARTNER');
    assert.equal((await q('select title from public.notifications'))[0].title, 'Harbour Books is approved');
  }));

test('incident updates reach the people affected, and internal notes do not', () =>
  scenario(async ({ as, server, q }) => {
    await as(U.alice);
    const [ticket] = await q(`insert into public.incidents (category, title) values ('PAYMENT', 'Charged twice') returning id`);
    await as(U.agent);
    await q('insert into public.incident_affected_users values ($1, $2)', [ticket.id, U.bob]);
    await q(`insert into public.incident_updates (incident_id, body, is_internal) values ($1, 'Secret', true)`, [ticket.id]);
    await q(`insert into public.incident_updates (incident_id, body, new_status) values ($1, 'Refunded', 'RESOLVED')`, [ticket.id]);
    await server();
    const sent = await q('select user_id, title, body, requires_acknowledgement as confirm from public.notifications order by user_id');
    assert.deepEqual(sent, [U.alice, U.bob].map((user_id) => ({
      user_id, title: 'Resolved: Charged twice', body: 'Refunded', confirm: true })));
    const work = await q('select id, channel, email, tokens from public.claim_deliveries(10) order by email, channel');
    assert.equal(work.length, 4, 'email and push for two people');
    assert.equal((await q('select id from public.claim_deliveries(10)')).length, 0, 'claimed work is not handed out twice');
    await q('select public.finish_delivery($1, true)', [work[0].id]);
    await q(`select public.finish_delivery($1, false, 'offline')`, [work[1].id]);
    const [a, b] = [work[0].id, work[1].id];
    const states = await q('select id, status from public.notification_deliveries where id = any($1::uuid[])', [[a, b]]);
    assert.deepEqual(Object.fromEntries(states.map((r) => [r.id, r.status])), { [a]: 'SENT', [b]: 'QUEUED' });
  }));

test('a phone moves to whoever signed in on it last', () =>
  scenario(async ({ as, q }) => {
    await as(U.alice);
    await q(`select public.save_push_token('ExponentPushToken[abc]')`);
    await as(U.bob);
    await q(`select public.save_push_token('ExponentPushToken[abc]')`);
    assert.equal((await q('select token from public.push_tokens')).length, 1);
    await as(U.alice);
    assert.equal((await q('select token from public.push_tokens')).length, 0);
  }));

test('a media kit is public only for adults who switched it on', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.alice);
    await q(`update public.profiles set handle = 'alice_films', bio = 'Cafes' where id = '${U.alice}'`);
    await denied(`update public.profiles set tier_expires_at = '2099-01-01' where id = '${U.alice}'`);
    await as(null);
    assert.equal((await q(`select * from public.media_kit('alice_films')`)).length, 0);
    await server();
    await q(`update public.profiles set media_kit_public = true, handle = coalesce(handle, 'teen_films')
             where id in ('${U.alice}', '${U.teen}')`);
    await as(null);
    assert.equal((await q(`select bio from public.media_kit('Alice_Films')`))[0].bio, 'Cafes');
    assert.equal((await q(`select * from public.media_kit('teen_films')`)).length, 0);
  }));

test('a checked follower count cannot be typed over, and is refreshed daily', () =>
  scenario(async ({ as, server, q, denied }) => {
    const row = `insert into public.linked_channels (user_id, network, channel_id, handle, title, followers)`;
    await as(U.alice);
    await q(`update public.profiles set handle = 'alice_films', media_kit_public = true where id = '${U.alice}'`);
    await denied(`${row} values ('${U.alice}', 'youtube', 'UC1', 'a', 'A', 9)`);
    await denied(`select * from public.claim_channels('youtube', 5)`);
    await server();
    await q(`${row} values ('${U.alice}', 'youtube', 'UC1', 'a', 'A', 1300)`);
    await denied(`${row} values ('${U.bob}', 'youtube', 'UC1', 'a', 'A', 1300)`, /duplicate key/);
    await as(U.alice);
    await q(`update public.profiles set followers = '{"youtube": 9000000, "tiktok": 50}' where id = '${U.alice}'`);
    await as(U.bob);
    assert.equal((await q('select * from public.linked_channels')).length, 0);
    await as(null);
    const kit = async () => (await q(`select followers, checked from public.media_kit('alice_films')`))[0];
    assert.deepEqual(await kit(), { followers: { youtube: 1300, tiktok: 50 }, checked: ['youtube'] });
    await server();
    assert.equal((await q(`select * from public.claim_channels('youtube', 5)`)).length, 0);
    await q(`update public.linked_channels set checked_at = now() - interval '2 days'`);
    assert.equal((await q(`select * from public.claim_channels('instagram', 5)`)).length, 0);
    assert.equal((await q(`select * from public.claim_channels('youtube', 5)`)).length, 1);
    assert.equal((await q(`select * from public.claim_channels('youtube', 5)`)).length, 0, 'claimed once');
    await as(U.alice);
    assert.equal((await q('select public.export_my_data() d'))[0].d.linked_channels.length, 1);
    await server();
    await q('delete from public.linked_channels');
    assert.deepEqual(await kit(), { followers: { tiktok: 50 }, checked: [] });
  }));

test('a password alone is not enough once two-step sign-in is on', () =>
  scenario(async ({ as, server, q, denied }) => {
    const check = 'select public.check_second_step()';
    await as(U.alice);
    await q(check);
    await server();
    await q(`insert into auth.mfa_factors (user_id, status) values ('${U.alice}', 'unverified')`);
    await as(U.alice);
    await q(check);
    await server();
    await q(`update auth.mfa_factors set status = 'verified'`);
    await as(U.alice);
    await denied(check, /authenticator app/);
    await as(U.alice, { aal: 'aal2' });
    await q(check);
    await as(U.bob);
    await q(check);
    await as(null);
    await q(check);
  }));

test('late incidents and high AI spend raise one alert each', () =>
  scenario(async ({ as, server, q }) => {
    await as(U.alice);
    await q(`insert into public.incidents (category, title) values ('BUG', 'Slow')`);
    await server();
    await q(`update public.incidents set assignee_id = '${U.agent}'`);
    await q(`update public.incidents set sla_due_at = now() - interval '1 minute'`);
    await q(`insert into public.ai_calls (kind, model, cost_micros) values ('story', 'm', 21000000)`);
    assert.equal((await q('select public.raise_alerts() as n'))[0].n, 2);
    assert.equal((await q('select public.raise_alerts() as n'))[0].n, 0);
    assert.equal((await q(`select title from public.notifications where user_id = '${U.agent}'`))[0].title, 'Out of time: Slow');
  }));

test('executive figures count only RoamCut income and are closed to everyone else', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    await q(`insert into public.payments (purpose, subject_id, description, amount_minor, fee_minor, currency, status, paid_at) values
      ('PLAN', '${U.alice}', 'Creator', 799, 0, 'GBP', 'PAID', now()),
      ('DEAL', '${U.alice}', 'Deal', 15000, 1500, 'GBP', 'PAID', now()),
      ('BILL_SHARE', '${U.alice}', 'Dinner', 900, 0, 'GBP', 'PAID', now())`);
    for (const who of [U.alice, U.hr, U.agent, U.partner]) {
      await as(who);
      await denied('select * from public.executive_days(current_date, current_date)');
      await denied('select * from public.executive_now()');
    }
    await q('select public.mark_active()');
    await as(U.admin);
    const [day] = await q('select b2c_minor::int, b2b_minor::int, active_users::int from public.executive_days(current_date, current_date)');
    assert.deepEqual(day, { b2c_minor: 799, b2b_minor: 1500, active_users: 1 });
    const [now] = await q('select users::int, monthly_users::int, roles from public.executive_now()');
    assert.equal(now.users, Object.keys(U).length);
    assert.equal(now.roles.HR_FINANCE_MANAGER, 2);
  }));

test('people search needs a staff role', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.alice);
    await denied(`select * from public.find_people('bob')`);
    assert.equal((await q('select * from public.support_staff()')).length, 0);
    await as(U.hr);
    assert.deepEqual((await q(`select email from public.find_people('BOB@')`)).map((r) => r.email), ['bob@example.test']);
    assert.equal((await q(`select * from public.find_people('b')`)).length, 0);
  }));

test('a data export holds the caller\'s records and nobody else\'s', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    await file(q, 'clip/a', U.alice, 'clip');
    await file(q, 'clip/b', U.bob, 'clip');
    await as(U.alice);
    const [{ mine }] = await q('select public.export_my_data() as mine');
    assert.equal(mine.account.email, 'alice@example.test');
    assert.deepEqual(mine.files.map((f) => f.key), ['clip/a']);
    assert.ok(!JSON.stringify(mine).includes(U.bob));
  }));

test('AI writing is for over 18s unless the setting changes', () =>
  scenario(async ({ as, server, q, denied }) => {
    await as(U.teen);
    await denied('select public.consume_ai_request()', /over 18s/);
    await server();
    await q(`update public.system_configs set value = '16' where key = 'ai.minimum_age'`);
    await as(U.teen);
    assert.equal((await q('select public.consume_ai_request() as n'))[0].n, 9);
  }));

test('a brand can aim a deal by creator size, and creators see what fits first', () =>
  scenario(async ({ as, server, q }) => {
    await server();
    const big = await offer(q, { kind: 'CREATOR_SPONSORSHIP', venue: null, budget: 90000 });
    await q('update public.b2b_campaigns set min_followers = 100000 where id = $1', [big]);
    const any = await offer(q, { kind: 'CREATOR_SPONSORSHIP', venue: null, budget: 5000 });
    await q(`update public.b2b_campaigns set created_at = now() - interval '1 day' where id = $1`, [any]);
    await as(U.alice);
    await q(`update public.profiles set followers = '{"instagram": 900, "tiktok": "lots"}' where id = '${U.alice}'`);
    assert.deepEqual(await q('select id, fits from public.open_deals()'), [{ id: any, fits: true }, { id: big, fits: false }]);
    await q(`update public.profiles set followers = '{"instagram": 90000, "tiktok": 20000}' where id = '${U.alice}'`);
    assert.ok((await q('select fits from public.open_deals()')).every((d) => d.fits));
  }));

test('map clips can be reported and their author blocked without being named', () =>
  scenario(async ({ as, server, q, changed, denied }) => {
    await server();
    await q(`update public.spots set latitude = 51.5, longitude = -0.1, location_source = 'PARTNER'`);
    await file(q, 'a', U.alice);
    await file(q, 'b', U.alice);
    await as(U.alice);
    await q(`insert into public.vibe_checkins (spot_id, video_key, duration_seconds, share_now)
      values ('${SPOT}', 'a', 5, true), ('${SPOT}', 'b', 5, true)`);
    await as(U.bob);
    const near = 'select id from public.live_checkins(51.6, -0.2)';
    assert.equal((await q('select id from public.live_checkins(48.8, 2.3)')).length, 0, 'other cities stay out');
    const [clip] = await q(near);
    assert.equal((await q(near)).length, 2);
    await q(`select public.report_checkin($1, 'Rude')`, [clip.id]);
    assert.equal((await q(near)).length, 1);
    await q(`select public.report_checkin($1, 'Rude again', true)`, [(await q(near))[0].id]);
    assert.equal((await q(near)).length, 0);
    await as(U.hr);
    assert.equal((await q(near)).length, 2, 'one report does not hide it from others');
    await as(U.agent);
    assert.equal(await changed('delete from public.vibe_checkins where id = $1', [clip.id]), 1);
    await as(U.alice);
    await denied(`select public.report_checkin('${clip.id}', 'x')`, /has gone/);
  }));

test('housekeeping finds only files that nothing uses', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    for (const [key, kind] of [['c1', 'clip'], ['c2', 'clip'], ['w1', 'wardrobe'], ['k1', 'checkin']]) await file(q, key, U.alice, kind);
    await q(`update public.files set created_at = now() - interval '3 days'`);
    await file(q, 'fresh', U.alice, 'clip');
    await q(`insert into public.content_items (author_id, video_key) values ('${U.alice}', 'c1')`);
    assert.deepEqual((await q('select * from public.unused_files() k order by 1')).map((r) => r.k), ['c2', 'k1', 'w1']);
    await as(U.alice);
    await denied('select public.unused_files()');
  }));

test('a manager sees names in their own team and nobody else', () =>
  scenario(async ({ as, q }) => {
    await as(U.boss);
    assert.deepEqual((await q('select full_name from public.my_team()')).map((r) => r.full_name), ['Worker']);
    await as(U.worker);
    assert.equal((await q('select * from public.my_team()')).length, 0);
  }));

test('agreeing to the terms is recorded once, by the person who agreed', () =>
  scenario(async ({ as, q, denied }) => {
    await as(U.alice);
    await q(`select public.agree_to_terms('2026-12-28')`);
    await q(`select public.agree_to_terms('2026-12-28')`);
    const mine = () => q('select version from public.agreements order by 1');
    assert.deepEqual(await mine(), [{ version: '2026-12-28' }]);
    assert.equal((await q('select terms_version from public.profiles where id = $1', [U.alice]))[0].terms_version, '2026-12-28');
    await denied(`select public.agree_to_terms('yes')`, /agreements_version_check/);
    await denied(`update public.profiles set terms_version = '2030-01-01' where id = '${U.alice}'`);
    await denied(`insert into public.agreements (user_id, version) values ('${U.alice}', '2027-01-01')`);
    await as(U.bob);
    assert.deepEqual(await mine(), []);
  }));

test('agreeing during sign-up is remembered', () =>
  scenario(async ({ q }) => {
    const [person] = await q(`insert into auth.users (email, raw_user_meta_data) values ('new@example.test', '{"terms_version": "2026-12-28"}') returning id`);
    assert.equal((await q('select terms_version from public.profiles where id = $1', [person.id]))[0].terms_version, '2026-12-28');
    const [odd] = await q(`insert into auth.users (email, raw_user_meta_data) values ('odd@example.test', '{"terms_version": "x"}') returning id`);
    assert.equal((await q('select terms_version from public.profiles where id = $1', [odd.id]))[0].terms_version, null);
  }));

test('a plan can be changed as often as the plan allows, from its own sources', () =>
  scenario(async ({ as, server, q, denied }) => {
    await server();
    const [{ id }] = await q(`select public.queue_direction('${U.alice}', '{"kind": "facts"}') as id`);
    await q('select * from public.claim_direction()');
    const edit = (n, who = U.alice) => `select public.queue_edit('${who}', '${id}', '{"kind": "facts"}', 'Shorter ${n}') as id`;
    await denied(edit(0), /could not find/);
    await q(`select public.finish_direction('${id}', '{"title": "Eye"}', null, '{"facts": []}')`);
    await denied(edit(0, U.bob), /could not find/);
    await denied(`select public.queue_edit('${U.alice}', '${id}', '{}', ' ')`, /what to change/);
    for (let n = 1; n <= 5; n += 1) {
      const [made] = await q(edit(n));
      if (n === 1) await denied(edit(9), /still writing/);
      await q('select * from public.claim_direction()');
      await q('select public.finish_direction($1, $2, $3)', [made.id, null, null]);
    }
    await denied(edit(6), /used all the changes/);
    await as(U.alice);
    const left = () => q('select public.edits_left() as edits, public.directions_left() as plans');
    assert.deepEqual(await left(), [{ edits: 0, plans: 2 }], 'changes and new films are counted apart');
    await denied('select * from public.direction_research');
    await server();
    await q(`update public.profiles set tier = 'STUDIO', tier_expires_at = now() + interval '1 day' where id = '${U.alice}'`);
    await q(edit(7));
    await as(U.alice);
    assert.equal((await left())[0].edits, -1);
    await denied(edit(8));
  }));

test('a film kept on the phone is taken off the server, and only by its owner', () =>
  scenario(async ({ server, q, denied }) => {
    await server();
    for (const [key, kind] of [['p1', 'photo'], ['p2', 'photo'], ['p3', 'photo'], ['f1', 'film'], ['c1', 'clip']]) await file(q, key, U.alice, kind);
    await q(`insert into public.content_items (author_id, video_key) values ('${U.alice}', 'c1')`);
    const design = JSON.stringify({ scenes: [{ key: 'p1', extras: [{ key: 'p2' }] }, { key: 'c1' }] });
    const add = async (status, preview, using) => (await q(`insert into public.films (owner_id, title, format, design, status, preview, film_key)
      values ('${U.alice}', 'Eye', 'REEL', $1, '${status}', ${preview}, 'f1') returning id`, [using]))[0].id;
    const film = await add('READY', false, design);
    const other = await add('QUEUED', false, JSON.stringify({ scenes: [{ key: 'p2' }] }));
    await denied(`select public.keep_on_phone('${U.bob}', '${film}')`, /could not find/);
    await denied(`select public.keep_on_phone('${U.alice}', '${other}')`, /not finished/);
    const keep = async () => (await q(`select * from public.keep_on_phone('${U.alice}', '${film}') k order by 1`)).map((r) => r.k);
    assert.deepEqual(await keep(), ['f1', 'p1'], 'nothing that is still needed is deleted');
    assert.deepEqual(await keep(), []);
  }));
