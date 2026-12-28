-- RoamCut. Author: Ajay Reddy Gopu
-- Made-up people and records for `npm run demo`. Never load this into a real project.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000001', 'admin@demo.test', '{"display_name": "Ajay Reddy Gopu"}'),
  ('00000000-0000-4000-8000-000000000002', 'support@demo.test', '{"display_name": "Sam Reid"}'),
  ('00000000-0000-4000-8000-000000000003', 'hr@demo.test', '{"display_name": "Lucy Wren"}'),
  ('00000000-0000-4000-8000-000000000004', 'cafe@demo.test', '{"display_name": "Ines Costa"}'),
  ('00000000-0000-4000-8000-000000000005', 'maya@demo.test', '{"display_name": "Maya Cole"}'),
  ('00000000-0000-4000-8000-000000000006', 'tom@demo.test', '{"display_name": "Tom Hart"}'),
  ('00000000-0000-4000-8000-000000000007', 'teen@demo.test', '{"display_name": "Zara Khan"}'),
  ('00000000-0000-4000-8000-000000000008', 'child@demo.test', '{"display_name": "Leo Hart"}');
insert into auth.users (email, raw_user_meta_data)
  select 'person' || n || '@demo.test', jsonb_build_object('display_name', 'Person ' || n) from generate_series(1, 140) n;

update public.profiles set terms_version = '2026-12-28', birth_date = '1994-05-12', created_at = now() - random() * interval '30 days';
update public.profiles set birth_date = current_date - interval '17 years' where id::text like '%000000000007';
update public.profiles set birth_date = current_date - interval '12 years' where id::text like '%000000000008';
update public.profiles set role = 'SUPER_ADMIN' where id::text like '%8000-000000000001';
update public.profiles set role = 'SUPPORT_AGENT' where id::text like '%8000-000000000002';
update public.profiles set role = 'HR_FINANCE_MANAGER' where id::text like '%8000-000000000003';
update public.profiles set role = 'B2B_PARTNER' where id::text like '%8000-000000000004';
update public.profiles set persona = 'CREATOR', handle = 'mayafilms', bio = 'Food and city walks, filmed on a phone.',
  followers = '{"instagram": 5200, "tiktok": 8400, "youtube": 1300}', media_kit_public = true,
  onboarded_at = now() where id::text like '%8000-000000000005';
update public.profiles set persona = 'TRAVELLER', onboarded_at = now() where id::text like '%8000-000000000006';

insert into public.spots (id, osm_id, label, latitude, longitude, location_source) values
  ('00000000-0000-4000-8000-000000000101', 'way/204068874', 'London Eye', 51.5033, -0.1196, 'OPENSTREETMAP'),
  ('00000000-0000-4000-8000-000000000102', 'node/900001', 'Riverside Cafe', 51.5069, -0.1160, 'OPENSTREETMAP'),
  ('00000000-0000-4000-8000-000000000103', 'node/900002', 'Harbour Books', 51.5081, -0.1248, 'OPENSTREETMAP');
insert into public.b2b_partners (id, owner_id, business_name, contact_email, verification) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000004', 'Riverside Cafe', 'cafe@demo.test', 'VERIFIED');
insert into public.b2b_partners (owner_id, business_name, contact_email)
  select id, 'Harbour Books', 'person1@demo.test' from auth.users where email = 'person1@demo.test';
insert into public.b2b_venues (id, partner_id, spot_id, verification) values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000102', 'VERIFIED');
insert into public.b2b_campaigns (id, partner_id, venue_id, kind, title, brief, terms, price_minor, discount_pct, budget_minor, capacity, status, min_followers, max_followers, created_at) values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000301', 'SKIP_THE_LINE', 'Skip the queue, 5 to 7 pm', null, 'Show your pass at the door.', null, null, null, 40, 'LIVE', null, null, now()),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000301', 'DISCOUNT', '10% off for students', null, 'Bring your student card.', null, 10, null, null, 'LIVE', null, null, now() - interval '1 day'),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000201', null, 'CREATOR_SPONSORSHIP', 'Riverside launch film', 'One 15-second clip and a map post from our terrace.', 'The brand may reuse the film for 6 months.', null, null, 15000, null, 'LIVE', null, 100000, now()),
  ('00000000-0000-4000-8000-000000000404', '00000000-0000-4000-8000-000000000201', null, 'CREATOR_SPONSORSHIP', 'Summer menu series', 'Four short films across June.', null, null, null, 240000, null, 'LIVE', 100000, null, now() - interval '2 days');
insert into public.campaign_views (campaign_id, user_id, day, opened)
  select '00000000-0000-4000-8000-000000000401', p.id, current_date - (random() * 6)::integer, random() < 0.45
  from public.profiles p where p.role = 'B2C_USER' on conflict do nothing;
insert into public.passes (campaign_id, user_id, code, status, valid_on, used_at)
  select '00000000-0000-4000-8000-000000000401', p.id, private.random_code(12), case when random() < 0.7 then 'USED' else 'ACTIVE' end::public.pass_status, current_date - (random() * 6)::integer, now()
  from public.profiles p where p.role = 'B2C_USER' and p.display_name like 'Person%' limit 46;
insert into public.passes (campaign_id, user_id, code) values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000006', 'DEMOPASS2345');

insert into public.employees (id, profile_id, employee_number, full_name, work_email, job_title, pay_basis, annual_salary_minor, hourly_rate_minor, tax_code, started_on, manager_id) values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000003', 'E101', 'Lucy Wren', 'hr@demo.test', 'People lead', 'SALARIED', 4080000, null, '1257L', '2026-01-05', null),
  ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000002', 'E102', 'Sam Reid', 'support@demo.test', 'Support lead', 'SALARIED', 3360000, null, '1257L', '2026-02-02', '00000000-0000-4000-8000-000000000501');
insert into public.employees (id, employee_number, full_name, work_email, job_title, pay_basis, hourly_rate_minor, tax_code, started_on, manager_id) values
  ('00000000-0000-4000-8000-000000000503', 'E103', 'Omar Aziz', 'omar@demo.test', 'Support agent', 'HOURLY', 1875, '1257L', '2026-03-16', '00000000-0000-4000-8000-000000000502');
insert into public.working_hours (employee_id, kind, started_at, ended_at, break_minutes, status)
  select '00000000-0000-4000-8000-000000000503', 'REGULAR', d + interval '9 hours', d + interval '17 hours 30 minutes', 30, 'APPROVED'
  from generate_series(date_trunc('month', now()) - interval '1 month', date_trunc('month', now()) - interval '1 day', interval '1 day') d where extract(isodow from d) < 6;
insert into public.working_hours (employee_id, kind, started_at, ended_at, status, note) values
  ('00000000-0000-4000-8000-000000000503', 'OVERTIME', date_trunc('month', now()) + interval '18 hours', date_trunc('month', now()) + interval '22 hours', 'SUBMITTED', 'Covered the late shift');

insert into public.incidents (id, reporter_id, category, title, description, severity, status, created_at) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000006', 'PAYMENT', 'Cards declined at checkout', 'My card worked elsewhere today.', 'P1', 'IDENTIFIED', now() - interval '35 minutes'),
  ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-000000000004', 'VENUE_DISPUTE', 'A guest says their pass was used twice', 'Shown at 17:40 and again at 18:05.', 'P2', 'OPEN', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-000000000603', '00000000-0000-4000-8000-000000000005', 'BUG', 'Map pin in the wrong street', null, 'P3', 'OPEN', now() - interval '5 hours'),
  ('00000000-0000-4000-8000-000000000604', '00000000-0000-4000-8000-000000000007', 'ACCOUNT', 'Change my email address', null, 'P4', 'OPEN', now() - interval '1 day');
update public.incidents set assignee_id = '00000000-0000-4000-8000-000000000002' where severity = 'P1';
insert into public.incident_updates (incident_id, author_id, body, new_status, is_internal, created_at) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000002', 'We can see failed payments and are looking into it.', 'INVESTIGATING', false, now() - interval '30 minutes'),
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000002', 'The card provider is slow. The backup is ready.', null, true, now() - interval '20 minutes'),
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000002', 'We found the cause and are switching provider.', 'IDENTIFIED', false, now() - interval '10 minutes');

insert into public.payments (purpose, payer_id, subject_id, item, description, amount_minor, fee_minor, currency, status, provider, provider_id, created_at, paid_at)
  select case when n % 4 = 0 then 'DEAL' when n % 3 = 0 then 'TRIP_PASS' else 'PLAN' end::public.payment_purpose, p.id, p.id, null, 'Sample', case when n % 4 = 0 then 15000 when n % 3 = 0 then 299 when n % 5 = 0 then 899 when n % 2 = 0 then 499 else 199 end,
         case when n % 4 = 0 then 1500 else 0 end, 'GBP', 'PAID', 'stripe', 'demo_' || n, now() - n * interval '7 hours', now() - n * interval '7 hours'
  from generate_series(1, 90) n join lateral (select id from public.profiles where display_name = 'Person ' || n) p on true;
insert into public.activity_days (user_id, day)
  select p.id, d::date from public.profiles p, generate_series(current_date - 29, current_date, interval '1 day') d
  where random() < 0.18 + 0.012 * (d::date - current_date + 29) on conflict do nothing;
insert into public.ai_calls (user_id, kind, model, input_tokens, output_tokens, cost_micros, created_at)
  select null, 'story', 'gemini-3.5-flash-lite', 1800, 320, 1340, now() - random() * interval '29 days' from generate_series(1, 700);
insert into public.content_items (author_id, title, topic, visibility, ai_script, created_at)
  select p.id, 'Sample clip', 'London', 'PUBLIC', '{"lines": [{"say": "Sample", "sources": []}]}', now() - random() * interval '29 days'
  from public.profiles p where p.display_name like 'Person%' and random() < 0.7;
insert into public.notifications (user_id, title, body, requires_acknowledgement, channels) values
  ('00000000-0000-4000-8000-000000000006', 'We fixed your double charge', 'Your refund is on its way. Please confirm you have seen this.', true, '{in_app}');
delete from public.notification_deliveries;
update public.system_configs set value = '{"files": {"active": "supabase"}}' where key = 'providers.selection';
-- Someone who joined before the terms were last changed.
update public.profiles set terms_version = null where display_name = 'Person 11';
