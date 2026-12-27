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
    assert.deepEqual(bare.map((r) => r.tablename).sort(), ['employee_pii', 'family_codes']);
  }));

test('only the intended functions and tables are open to clients', () =>
  scenario(async ({ q }) => {
    const fns = await q(`select p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    assert.deepEqual(fns.map((r) => r.proname),
      ['acknowledge_notification', 'can_use_location', 'consume_ai_request', 'create_family_code',
        'get_employee_pii', 'join_family', 'live_checkins', 'mark_notification_read',
        'set_birth_date', 'set_employee_pii']);
    const anon = await q(`select distinct table_name from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'`);
    assert.deepEqual(anon.map((r) => r.table_name), ['system_configs']);
  }));

test('signed-out visitors see public config only', () =>
  scenario(async ({ as, q, denied }) => {
    await as(null);
    const keys = (await q('select key from public.system_configs')).map((r) => r.key).sort();
    assert.deepEqual(keys, ['ai.free_tier_daily_requests', 'ai.paid_daily_requests', 'features.flags', 'pricing.b2c']);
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
    await denied(`update public.profiles set tier = 'PRO' where id = '${U.alice}'`);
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
