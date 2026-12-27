-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- RoamCut: initial schema, row-level security and audit trail
--
-- Conventions
--   * Money is stored as integer minor units (pence, cents). Never floats.
--   * Every table has RLS on. A table with no policy is closed to app users.
--   * Client roles (anon, authenticated) get explicit grants only.
--   * Helpers used by policies live in `private`, which the API does not expose.
--   * The service_role key bypasses RLS. Use it on the server only.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto   with schema extensions;
create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, anon, service_role;

-- Start closed: undo Supabase's broad default grants for objects made here.
alter default privileges in schema public revoke all on tables from anon, authenticated;
-- Postgres still lets PUBLIC run new functions, so revoke that in each migration
-- that adds one. The test suite fails if a function is left open.
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.user_role as enum
  ('B2C_USER', 'B2B_PARTNER', 'SUPPORT_AGENT', 'HR_FINANCE_MANAGER', 'SUPER_ADMIN');
create type public.subscription_tier as enum ('FREE', 'PRO', 'TRIP_PASS');
create type public.vibe_persona as enum ('TRAVELLER', 'CREATOR', 'EXPLORER');
create type public.content_visibility as enum ('PRIVATE', 'PUBLIC');
create type public.split_status as enum ('OPEN', 'SETTLED', 'CANCELLED');
create type public.verification_status as enum ('PENDING', 'VERIFIED', 'REJECTED');
create type public.campaign_kind as enum ('SKIP_THE_LINE', 'DISCOUNT', 'CREATOR_SPONSORSHIP');
create type public.campaign_status as enum ('DRAFT', 'LIVE', 'PAUSED', 'ENDED');
create type public.pay_basis as enum ('SALARIED', 'HOURLY');
create type public.employment_status as enum ('ACTIVE', 'ON_LEAVE', 'TERMINATED');
create type public.time_entry_kind as enum ('REGULAR', 'OVERTIME', 'PTO', 'SICK');
create type public.time_entry_status as enum ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');
create type public.payslip_status as enum ('DRAFT', 'ISSUED', 'VOID');
create type public.incident_category as enum
  ('BUG', 'PAYMENT', 'VENUE_DISPUTE', 'ACCOUNT', 'SYSTEM_ALERT', 'OTHER');
create type public.incident_severity as enum ('P1', 'P2', 'P3', 'P4');
create type public.incident_status as enum
  ('OPEN', 'INVESTIGATING', 'IDENTIFIED', 'FIX_DEPLOYED', 'RESOLVED', 'CLOSED');
create type public.notification_channel as enum ('email', 'push', 'in_app');
create type public.delivery_status as enum ('QUEUED', 'SENT', 'DELIVERED', 'FAILED');

-- -----------------------------------------------------------------------------
-- Identity, configuration and audit
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          public.user_role not null default 'B2C_USER',
  tier          public.subscription_tier not null default 'FREE',
  display_name  text check (char_length(display_name) <= 80),
  avatar_key    text,
  persona       public.vibe_persona,
  home_currency char(3) not null default 'GBP' check (home_currency ~ '^[A-Z]{3}$'),
  locale        text not null default 'en-GB',
  onboarded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- No foreign key on actor_id: the trail must outlive a deleted account.
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id    uuid,
  action      text not null,
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb
);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_time_idx on public.audit_logs (occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

create table public.system_configs (
  key         text primary key check (key ~ '^[a-z0-9_.]+$'),
  value       jsonb not null,
  description text,
  -- Public rows can be read by the apps (flags, prices). Never put secrets here.
  is_public   boolean not null default false,
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Role helpers (used by policies)
--
-- The role is read from the database, not from the JWT, so demoting someone
-- takes effect on their next request instead of when their token expires.
-- -----------------------------------------------------------------------------
create function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
      or not exists (
        select 1 from public.system_configs
        where key = 'security.require_mfa_for_staff' and value = 'true'::jsonb);
$$;

-- True if the caller holds one of the roles. SUPER_ADMIN always qualifies.
create function private.has_role(variadic roles public.user_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role = 'SUPER_ADMIN' or p.role = any (roles))
  ) and private.mfa_ok();
$$;

create function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('SUPER_ADMIN');
$$;

-- -----------------------------------------------------------------------------
-- Shared trigger functions
-- -----------------------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Blocks app users from changing the columns named in the trigger arguments.
-- SUPER_ADMIN and server-side code (service_role, definer functions) may.
create function private.guard_columns() returns trigger
language plpgsql set search_path = '' as $$
declare
  col text;
begin
  if current_user not in ('authenticated', 'anon') or private.is_super_admin() then
    return new;
  end if;
  foreach col in array tg_argv loop
    if to_jsonb(new) -> col is distinct from to_jsonb(old) -> col then
      raise exception 'Column %.% cannot be changed by this user', tg_table_name, col
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if o is not distinct from n then
    return null;
  end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce(n ->> 'id', o ->> 'id', n ->> 'key', o ->> 'key'), o, n);
  return null;
end $$;

create function private.block_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end $$;

create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.block_mutation();
create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.block_mutation();

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns('id', 'role', 'tier', 'created_at');
-- Only role and tier changes are audited, so ordinary edits leave no personal data behind.
create trigger profiles_audit after update on public.profiles
  for each row when (old.role is distinct from new.role or old.tier is distinct from new.tier)
  execute function private.audit_row();

create function private.stamp_config() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger system_configs_stamp before insert or update on public.system_configs
  for each row execute function private.stamp_config();
create trigger system_configs_audit after insert or update or delete on public.system_configs
  for each row execute function private.audit_row();

-- Every sign-up starts as B2C_USER. User-supplied metadata never sets the role.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name',
                                new.raw_user_meta_data ->> 'full_name'), 80));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- Spots and content
-- -----------------------------------------------------------------------------
-- Google's terms let you keep a place ID indefinitely but restrict storing other
-- Places content. So Google names, hours and ratings are fetched live by ID, and
-- anything stored here must come from the sources allowed below.
create table public.spots (
  id                   uuid primary key default gen_random_uuid(),
  google_place_id      text not null unique,
  label                text,
  latitude             double precision check (latitude between -90 and 90),
  longitude            double precision check (longitude between -180 and 180),
  location_source      text check (location_source in ('WIKIPEDIA', 'OPENSTREETMAP', 'PARTNER')),
  wikipedia_title      text,
  wikipedia_summary    text,
  wikipedia_url        text,
  wikipedia_fetched_at timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check ((latitude is null) = (longitude is null)),
  check ((label is null and latitude is null) or location_source is not null),
  -- Wikipedia text is CC BY-SA: keep the link needed for attribution.
  check (wikipedia_summary is null or wikipedia_url is not null)
);
create index spots_location_idx on public.spots (latitude, longitude);
create trigger spots_touch before update on public.spots
  for each row execute function private.touch_updated_at();

create table public.content_items (
  id                uuid primary key default gen_random_uuid(),
  author_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  spot_id           uuid references public.spots (id) on delete set null,
  title             text check (char_length(title) <= 160),
  ai_script         jsonb,
  ai_model          text,
  -- The sources behind the script, so each claim can be traced.
  grounding_sources jsonb not null default '[]'::jsonb,
  video_key         text,
  video_metadata    jsonb not null default '{}'::jsonb,
  visibility        public.content_visibility not null default 'PRIVATE',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index content_items_author_idx on public.content_items (author_id, created_at desc);
create index content_items_spot_idx on public.content_items (spot_id) where visibility = 'PUBLIC';
create trigger content_items_touch before update on public.content_items
  for each row execute function private.touch_updated_at();

create table public.vibe_checkins (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  spot_id          uuid not null references public.spots (id) on delete cascade,
  video_key        text not null,
  duration_seconds numeric(3, 1) not null check (duration_seconds > 0 and duration_seconds <= 5),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '12 hours'
);
create index vibe_checkins_spot_idx on public.vibe_checkins (spot_id, expires_at desc);
create index vibe_checkins_user_idx on public.vibe_checkins (user_id);
create index vibe_checkins_expiry_idx on public.vibe_checkins (expires_at);

-- The server sets both times, so a client cannot extend its own check-in.
create function private.stamp_checkin() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.expires_at := now() + interval '12 hours';
  return new;
end $$;
create trigger vibe_checkins_stamp before insert on public.vibe_checkins
  for each row execute function private.stamp_checkin();

-- -----------------------------------------------------------------------------
-- Split bills and wardrobe
-- -----------------------------------------------------------------------------
create table public.split_bills (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title           text not null check (char_length(title) between 1 and 120),
  receipt_key     text,
  ocr_result      jsonb,
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  total_minor     bigint not null check (total_minor >= 0),
  settle_currency char(3) not null check (settle_currency ~ '^[A-Z]{3}$'),
  fx_rate         numeric(18, 8) not null default 1 check (fx_rate > 0),
  fx_rate_at      timestamptz,
  status          public.split_status not null default 'OPEN',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (currency <> settle_currency or fx_rate = 1)
);
create index split_bills_owner_idx on public.split_bills (owner_id, created_at desc);
create trigger split_bills_touch before update on public.split_bills
  for each row execute function private.touch_updated_at();
create trigger split_bills_guard before update on public.split_bills
  for each row execute function private.guard_columns('id', 'owner_id', 'created_at');

create table public.split_bill_participants (
  id            uuid primary key default gen_random_uuid(),
  split_bill_id uuid not null references public.split_bills (id) on delete cascade,
  -- Null for a friend without an account.
  user_id       uuid references public.profiles (id) on delete set null,
  name          text not null check (char_length(name) between 1 and 80),
  share_minor   bigint not null check (share_minor >= 0),
  paid_at       timestamptz,
  unique (split_bill_id, user_id)
);
create index split_participants_user_idx on public.split_bill_participants (user_id);

-- Definer helpers stop the two tables' policies from recursing into each other.
create function private.owns_split_bill(bill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.split_bills where id = bill and owner_id = auth.uid());
$$;
create function private.in_split_bill(bill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.split_bill_participants
                 where split_bill_id = bill and user_id = auth.uid());
$$;

create table public.wardrobe_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  image_key  text not null,
  category   text check (category in
               ('TOP', 'BOTTOM', 'DRESS', 'OUTERWEAR', 'SHOES', 'ACCESSORY', 'OTHER')),
  colours    text[] not null default '{}',
  warmth     smallint check (warmth between 1 and 5),
  waterproof boolean not null default false,
  created_at timestamptz not null default now()
);
create index wardrobe_items_user_idx on public.wardrobe_items (user_id);

-- -----------------------------------------------------------------------------
-- B2B partners, venues and campaigns
-- -----------------------------------------------------------------------------
create table public.b2b_partners (
  id                        uuid primary key default gen_random_uuid(),
  owner_id                  uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  business_name             text not null check (char_length(business_name) between 1 and 160),
  contact_email             text not null,
  verification              public.verification_status not null default 'PENDING',
  stripe_connect_account_id text unique,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index b2b_partners_owner_idx on public.b2b_partners (owner_id);
create trigger b2b_partners_touch before update on public.b2b_partners
  for each row execute function private.touch_updated_at();
-- business_name is guarded so a verified partner cannot rename itself.
create trigger b2b_partners_guard before update on public.b2b_partners
  for each row execute function private.guard_columns(
    'id', 'owner_id', 'business_name', 'verification', 'stripe_connect_account_id', 'created_at');
create trigger b2b_partners_audit after insert or update or delete on public.b2b_partners
  for each row execute function private.audit_row();

create table public.b2b_venues (
  id           uuid primary key default gen_random_uuid(),
  partner_id   uuid not null references public.b2b_partners (id) on delete cascade,
  spot_id      uuid not null references public.spots (id) on delete restrict,
  verification public.verification_status not null default 'PENDING',
  created_at   timestamptz not null default now(),
  unique (partner_id, spot_id)
);
-- Several businesses may claim a venue; only one claim can be verified.
create unique index b2b_venues_one_verified_idx on public.b2b_venues (spot_id)
  where verification = 'VERIFIED';
create trigger b2b_venues_guard before update on public.b2b_venues
  for each row execute function private.guard_columns(
    'id', 'partner_id', 'spot_id', 'verification', 'created_at');

create function private.owns_partner(partner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.b2b_partners where id = partner and owner_id = auth.uid());
$$;

-- A campaign needs a verified business and, if it names a venue, a verified claim to it.
create function private.can_run_campaign(partner uuid, venue uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.b2b_partners
                 where id = partner and owner_id = auth.uid() and verification = 'VERIFIED')
     and (venue is null or exists (
           select 1 from public.b2b_venues
           where id = venue and partner_id = partner and verification = 'VERIFIED'));
$$;

create table public.b2b_campaigns (
  id           uuid primary key default gen_random_uuid(),
  partner_id   uuid not null references public.b2b_partners (id) on delete cascade,
  venue_id     uuid references public.b2b_venues (id) on delete restrict,
  kind         public.campaign_kind not null,
  title        text not null check (char_length(title) between 1 and 160),
  brief        text,
  terms        text,
  price_minor  bigint check (price_minor >= 0),
  discount_pct smallint check (discount_pct between 1 and 100),
  budget_minor bigint check (budget_minor >= 0),
  currency     char(3) not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  capacity     integer check (capacity > 0),
  status       public.campaign_status not null default 'DRAFT',
  starts_at    timestamptz,
  ends_at      timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (kind = 'CREATOR_SPONSORSHIP' or venue_id is not null),
  check (kind <> 'DISCOUNT' or discount_pct is not null)
);
create index b2b_campaigns_partner_idx on public.b2b_campaigns (partner_id);
create index b2b_campaigns_live_idx on public.b2b_campaigns (venue_id) where status = 'LIVE';
create trigger b2b_campaigns_touch before update on public.b2b_campaigns
  for each row execute function private.touch_updated_at();
create trigger b2b_campaigns_audit after insert or update or delete on public.b2b_campaigns
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- HR and payroll
-- -----------------------------------------------------------------------------
create table public.employees (
  id                uuid primary key default gen_random_uuid(),
  -- Set to null if the login is deleted; payroll records must be kept.
  profile_id        uuid unique references public.profiles (id) on delete set null,
  employee_number   text not null unique,
  full_name         text not null,
  work_email        text not null,
  job_title         text not null,
  manager_id        uuid references public.employees (id) on delete set null,
  pay_basis         public.pay_basis not null,
  annual_salary_minor bigint check (annual_salary_minor >= 0),
  hourly_rate_minor bigint check (hourly_rate_minor >= 0),
  currency          char(3) not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  tax_code          text,
  status            public.employment_status not null default 'ACTIVE',
  started_on        date not null,
  ended_on          date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (manager_id is distinct from id),
  check (ended_on is null or ended_on >= started_on),
  check ((pay_basis = 'SALARIED' and annual_salary_minor is not null)
      or (pay_basis = 'HOURLY' and hourly_rate_minor is not null))
);
create index employees_manager_idx on public.employees (manager_id);
create trigger employees_touch before update on public.employees
  for each row execute function private.touch_updated_at();
create trigger employees_audit after insert or update or delete on public.employees
  for each row execute function private.audit_row();

-- Encrypted columns, held apart from `employees`. No app role can read this table;
-- access is only through set_employee_pii() and get_employee_pii() below.
create table public.employee_pii (
  employee_id     uuid primary key references public.employees (id) on delete cascade,
  national_id_enc bytea,
  bank_sort_enc   bytea,
  bank_account_enc bytea,
  updated_at      timestamptz not null default now()
);

create function private.my_employee_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.employees where profile_id = auth.uid();
$$;
create function private.manages(employee uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees
                 where id = employee and manager_id = private.my_employee_id());
$$;
-- HR may edit payroll data, but not their own. SUPER_ADMIN covers that case.
create function private.can_edit_payroll(employee uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_super_admin()
      or (private.has_role('HR_FINANCE_MANAGER')
          and employee is distinct from private.my_employee_id());
$$;

create table public.working_hours (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id) on delete restrict,
  kind          public.time_entry_kind not null default 'REGULAR',
  started_at    timestamptz not null default now(),
  ended_at      timestamptz,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  worked_minutes integer generated always as
    ((extract(epoch from (ended_at - started_at)) / 60)::integer - break_minutes) stored,
  status        public.time_entry_status not null default 'DRAFT',
  note          text,
  reviewed_by   uuid,  -- no foreign key: kept after the reviewer's account is deleted
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at),
  check (worked_minutes is null or worked_minutes >= 0),
  check (status = 'DRAFT' or ended_at is not null),
  -- No overlapping entries, which also means only one open clock-in at a time.
  exclude using gist (employee_id with =, tstzrange(started_at, ended_at) with &&)
    where (status <> 'REJECTED')
);
create trigger working_hours_touch before update on public.working_hours
  for each row execute function private.touch_updated_at();

-- Records who reviewed an entry and when; the client cannot choose either value.
create function private.stamp_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('APPROVED', 'REJECTED') then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    else
      new.reviewed_by := old.reviewed_by;
      new.reviewed_at := old.reviewed_at;
    end if;
  else
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end $$;
create trigger working_hours_review before insert or update on public.working_hours
  for each row execute function private.stamp_review();
create trigger working_hours_guard before update on public.working_hours
  for each row execute function private.guard_columns('id', 'employee_id', 'created_at');
create trigger working_hours_audit after insert or update or delete on public.working_hours
  for each row execute function private.audit_row();

create table public.payslips (
  id                 uuid primary key default gen_random_uuid(),
  employee_id        uuid not null references public.employees (id) on delete restrict,
  period_start       date not null,
  period_end         date not null,
  pay_date           date not null,
  currency           char(3) not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  base_pay_minor     bigint not null default 0 check (base_pay_minor >= 0),
  overtime_minor     bigint not null default 0 check (overtime_minor >= 0),
  bonus_minor        bigint not null default 0 check (bonus_minor >= 0),
  income_tax_minor   bigint not null default 0,  -- may be negative: a tax refund
  social_insurance_minor bigint not null default 0 check (social_insurance_minor >= 0),
  pension_minor      bigint not null default 0 check (pension_minor >= 0),
  student_loan_minor bigint not null default 0 check (student_loan_minor >= 0),
  other_deductions_minor bigint not null default 0 check (other_deductions_minor >= 0),
  gross_minor        bigint generated always as
    (base_pay_minor + overtime_minor + bonus_minor) stored,
  deductions_minor   bigint generated always as
    (income_tax_minor + social_insurance_minor + pension_minor
     + student_loan_minor + other_deductions_minor) stored,
  net_minor          bigint generated always as
    (base_pay_minor + overtime_minor + bonus_minor
     - income_tax_minor - social_insurance_minor - pension_minor
     - student_loan_minor - other_deductions_minor) stored,
  calculation        jsonb not null default '{}'::jsonb,
  -- Object key in a private R2 bucket. Serve it through short-lived signed URLs.
  pdf_r2_key         text,
  status             public.payslip_status not null default 'DRAFT',
  issued_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (period_end >= period_start),
  check (net_minor >= 0)
);
create unique index payslips_one_per_period_idx
  on public.payslips (employee_id, period_start, period_end) where status <> 'VOID';
create trigger payslips_touch before update on public.payslips
  for each row execute function private.touch_updated_at();

-- Once issued, a payslip can only be voided or have its PDF attached.
create function private.lock_payslip() returns trigger
language plpgsql set search_path = '' as $$
declare
  -- Generated columns are not computed yet in a BEFORE trigger, so skip them too.
  mutable text[] := array['status', 'pdf_r2_key', 'updated_at', 'issued_at',
                          'gross_minor', 'deductions_minor', 'net_minor'];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'DRAFT' then
      raise exception 'Issued payslips cannot be deleted; void them instead' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'DRAFT' then
    if to_jsonb(new) - mutable is distinct from to_jsonb(old) - mutable
       or (old.pdf_r2_key is not null and new.pdf_r2_key is distinct from old.pdf_r2_key)
       or not (new.status = old.status or (old.status = 'ISSUED' and new.status = 'VOID')) then
      raise exception 'Issued payslips are locked; void and reissue' using errcode = '42501';
    end if;
    new.issued_at := old.issued_at;
  elsif new.status = 'ISSUED' then
    new.issued_at := now();
  else
    new.issued_at := null;
  end if;
  return new;
end $$;
-- Named to run after the touch trigger; BEFORE triggers fire alphabetically.
create trigger payslips_zlock before insert or update or delete on public.payslips
  for each row execute function private.lock_payslip();
create trigger payslips_audit after insert or update or delete on public.payslips
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- Incidents and notifications
-- -----------------------------------------------------------------------------
create table public.incidents (
  id          uuid primary key default gen_random_uuid(),
  reference   bigint generated always as identity unique,
  -- Null for automated system alerts.
  reporter_id uuid default auth.uid() references public.profiles (id) on delete set null,
  category    public.incident_category not null,
  title       text not null check (char_length(title) between 1 and 200),
  description text,
  severity    public.incident_severity not null default 'P4',
  status      public.incident_status not null default 'OPEN',
  assignee_id uuid references public.profiles (id) on delete set null,
  root_cause  text,
  sla_due_at  timestamptz,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index incidents_queue_idx on public.incidents (status, severity, sla_due_at);
create index incidents_reporter_idx on public.incidents (reporter_id);
create index incidents_assignee_idx on public.incidents (assignee_id);

create function private.stamp_incident() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  minutes integer;
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  end if;
  if tg_op = 'INSERT' or new.severity is distinct from old.severity then
    select (value ->> new.severity::text)::integer into minutes
      from public.system_configs where key = 'support.sla_minutes';
    new.sla_due_at := new.created_at + make_interval(mins => coalesce(minutes, 4320));
  end if;
  if new.status in ('RESOLVED', 'CLOSED') then
    new.resolved_at := coalesce(new.resolved_at, now());
  else
    new.resolved_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger incidents_stamp before insert or update on public.incidents
  for each row execute function private.stamp_incident();
create trigger incidents_guard before update on public.incidents
  for each row execute function private.guard_columns('id', 'reporter_id', 'created_at');

-- Users touched by an incident they did not report themselves.
create table public.incident_affected_users (
  incident_id uuid not null references public.incidents (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  primary key (incident_id, user_id)
);
create index incident_affected_user_idx on public.incident_affected_users (user_id);

create function private.can_see_incident(incident uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.incidents where id = incident and reporter_id = auth.uid())
      or exists (select 1 from public.incident_affected_users
                 where incident_id = incident and user_id = auth.uid());
$$;
create function private.reported_incident(incident uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.incidents where id = incident and reporter_id = auth.uid());
$$;

create table public.incident_updates (
  id          uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id) on delete cascade,
  author_id   uuid default auth.uid() references public.profiles (id) on delete set null,
  body        text not null check (char_length(body) between 1 and 5000),
  -- When set, the incident moves to this status.
  new_status  public.incident_status,
  is_internal boolean not null default false,
  created_at  timestamptz not null default now(),
  check (not (is_internal and new_status is not null))
);
create index incident_updates_timeline_idx on public.incident_updates (incident_id, created_at);

create function private.apply_incident_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.new_status is not null then
    update public.incidents set status = new.new_status where id = new.incident_id;
  end if;
  return null;
end $$;
create trigger incident_updates_apply after insert on public.incident_updates
  for each row execute function private.apply_incident_update();

create table public.notifications (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.profiles (id) on delete cascade,
  incident_id              uuid references public.incidents (id) on delete cascade,
  payslip_id               uuid references public.payslips (id) on delete cascade,
  title                    text not null,
  body                     text not null,
  data                     jsonb not null default '{}'::jsonb,
  channels                 public.notification_channel[] not null default '{in_app}'
                             check (cardinality(channels) > 0),
  requires_acknowledgement boolean not null default false,
  read_at                  timestamptz,
  acknowledged_at          timestamptz,
  created_at               timestamptz not null default now(),
  check (acknowledged_at is null or requires_acknowledgement)
);
create index notifications_inbox_idx on public.notifications (user_id, created_at desc);

create table public.notification_deliveries (
  id              uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  channel         public.notification_channel not null,
  status          public.delivery_status not null default 'QUEUED',
  provider_id     text,
  error           text,
  updated_at      timestamptz not null default now(),
  unique (notification_id, channel)
);

-- -----------------------------------------------------------------------------
-- Functions the apps may call
-- -----------------------------------------------------------------------------
-- The server sets the times, so an acknowledgement cannot be backdated.
create function public.mark_notification_read(notification_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = coalesce(read_at, now())
  where id = notification_id and user_id = auth.uid();
$$;

create function public.acknowledge_notification(notification_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  ts timestamptz;
begin
  update public.notifications n
     set acknowledged_at = coalesce(n.acknowledged_at, now()),
         read_at = coalesce(n.read_at, now())
   where n.id = notification_id and n.user_id = auth.uid() and n.requires_acknowledgement
  returning n.acknowledged_at into ts;
  if ts is null then
    raise exception 'Notification not found or needs no acknowledgement' using errcode = 'P0002';
  end if;
  return ts;
end $$;

-- The key lives in Supabase Vault under the name `pii_key`, outside this schema.
create function private.pii_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'pii_key';
  if k is null or length(k) < 32 then
    raise exception 'Vault secret pii_key is missing or shorter than 32 characters';
  end if;
  return k;
end $$;
revoke all on function private.pii_key() from public;

create function public.set_employee_pii(
  employee uuid, national_id text, bank_sort_code text, bank_account text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  if not private.can_edit_payroll(employee) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  k := private.pii_key();
  insert into public.employee_pii as p
    (employee_id, national_id_enc, bank_sort_enc, bank_account_enc)
  values (employee,
          extensions.pgp_sym_encrypt(national_id, k, 'cipher-algo=aes256'),
          extensions.pgp_sym_encrypt(bank_sort_code, k, 'cipher-algo=aes256'),
          extensions.pgp_sym_encrypt(bank_account, k, 'cipher-algo=aes256'))
  on conflict (employee_id) do update
    set national_id_enc = excluded.national_id_enc,
        bank_sort_enc = excluded.bank_sort_enc,
        bank_account_enc = excluded.bank_account_enc,
        updated_at = now();
  insert into public.audit_logs (actor_id, action, table_name, record_id)
  values (auth.uid(), 'PII_WRITE', 'employee_pii', employee::text);
end $$;

create function public.get_employee_pii(employee uuid)
returns table (national_id text, bank_sort_code text, bank_account text)
language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  if not (private.has_role('HR_FINANCE_MANAGER')
          or employee is not distinct from private.my_employee_id()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  k := private.pii_key();
  insert into public.audit_logs (actor_id, action, table_name, record_id)
  values (auth.uid(), 'PII_READ', 'employee_pii', employee::text);
  return query
    select extensions.pgp_sym_decrypt(p.national_id_enc, k),
           extensions.pgp_sym_decrypt(p.bank_sort_enc, k),
           extensions.pgp_sym_decrypt(p.bank_account_enc, k)
    from public.employee_pii p where p.employee_id = employee;
end $$;

-- Server only: run on a schedule. Returns the video keys to delete from R2.
create function public.purge_expired_checkins() returns setof text
language sql security definer set search_path = '' as $$
  delete from public.vibe_checkins where expires_at < now() returning video_key;
$$;

-- -----------------------------------------------------------------------------
-- Row-level security
--
-- auth.uid() and role checks are wrapped in (select ...) so Postgres evaluates
-- them once per query instead of once per row.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Profiles
grant select, update on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or (select private.has_role('SUPPORT_AGENT', 'HR_FINANCE_MANAGER')));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()))
  with check (id = (select auth.uid()) or (select private.is_super_admin()));

-- Audit log: read by SUPER_ADMIN, written only by triggers
grant select on public.audit_logs to authenticated;
create policy audit_select on public.audit_logs for select to authenticated
  using ((select private.is_super_admin()));

-- System configuration
grant select on public.system_configs to anon;
grant select, insert, update, delete on public.system_configs to authenticated;
create policy configs_public on public.system_configs for select to anon, authenticated
  using (is_public);
create policy configs_admin on public.system_configs for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- Spots: readable by signed-in users, written by the server or SUPER_ADMIN
grant select, insert, update, delete on public.spots to authenticated;
create policy spots_select on public.spots for select to authenticated using (true);
create policy spots_admin on public.spots for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- Content
grant select, insert, update, delete on public.content_items to authenticated;
create policy content_select on public.content_items for select to authenticated
  using (author_id = (select auth.uid()) or visibility = 'PUBLIC');
create policy content_own on public.content_items for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy content_admin on public.content_items for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- Vibe check-ins: never updated; expired ones are hidden from other users
grant select, insert, delete on public.vibe_checkins to authenticated;
create policy checkins_select on public.vibe_checkins for select to authenticated
  using (expires_at > now() or user_id = (select auth.uid())
         or (select private.is_super_admin()));
create policy checkins_insert on public.vibe_checkins for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy checkins_delete on public.vibe_checkins for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

-- Split bills
grant select, insert, update, delete on public.split_bills to authenticated;
create policy bills_select on public.split_bills for select to authenticated
  using (owner_id = (select auth.uid()) or private.in_split_bill(id)
         or (select private.is_super_admin()));
create policy bills_own on public.split_bills for all to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_super_admin()))
  with check (owner_id = (select auth.uid()) or (select private.is_super_admin()));

grant select, insert, update, delete on public.split_bill_participants to authenticated;
create policy participants_select on public.split_bill_participants for select to authenticated
  using (private.owns_split_bill(split_bill_id) or private.in_split_bill(split_bill_id)
         or (select private.is_super_admin()));
create policy participants_owner on public.split_bill_participants for all to authenticated
  using (private.owns_split_bill(split_bill_id) or (select private.is_super_admin()))
  with check (private.owns_split_bill(split_bill_id) or (select private.is_super_admin()));

-- Wardrobe
grant select, insert, update, delete on public.wardrobe_items to authenticated;
create policy wardrobe_own on public.wardrobe_items for all to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_super_admin()));

-- Partners: anyone signed in may apply; only SUPER_ADMIN or the server verifies
grant select, insert, update, delete on public.b2b_partners to authenticated;
create policy partners_select on public.b2b_partners for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.has_role('SUPPORT_AGENT')));
create policy partners_apply on public.b2b_partners for insert to authenticated
  with check (owner_id = (select auth.uid()) and verification = 'PENDING'
              and stripe_connect_account_id is null);
create policy partners_update on public.b2b_partners for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy partners_admin on public.b2b_partners for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

grant select, insert, update, delete on public.b2b_venues to authenticated;
create policy venues_select on public.b2b_venues for select to authenticated
  using (verification = 'VERIFIED' or private.owns_partner(partner_id)
         or (select private.has_role('SUPPORT_AGENT')));
create policy venues_claim on public.b2b_venues for insert to authenticated
  with check (private.owns_partner(partner_id) and verification = 'PENDING');
create policy venues_withdraw on public.b2b_venues for delete to authenticated
  using (private.owns_partner(partner_id));
create policy venues_admin on public.b2b_venues for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

grant select, insert, update, delete on public.b2b_campaigns to authenticated;
create policy campaigns_select on public.b2b_campaigns for select to authenticated
  using ((status = 'LIVE' and (starts_at is null or starts_at <= now())
                          and (ends_at is null or ends_at > now()))
         or private.owns_partner(partner_id)
         or (select private.has_role('SUPPORT_AGENT')));
create policy campaigns_insert on public.b2b_campaigns for insert to authenticated
  with check (private.can_run_campaign(partner_id, venue_id));
create policy campaigns_update on public.b2b_campaigns for update to authenticated
  using (private.owns_partner(partner_id))
  with check (private.can_run_campaign(partner_id, venue_id));
create policy campaigns_delete on public.b2b_campaigns for delete to authenticated
  using (private.owns_partner(partner_id) and status = 'DRAFT');
create policy campaigns_admin on public.b2b_campaigns for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- Employees. employee_pii deliberately has no grant and no policy.
grant select, insert, update, delete on public.employees to authenticated;
create policy employees_select on public.employees for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.has_role('HR_FINANCE_MANAGER')));
-- profile_id is checked too, so HR cannot slip past by re-linking a record to themselves.
create policy employees_insert on public.employees for insert to authenticated
  with check (private.can_edit_payroll(id)
              and (profile_id is distinct from (select auth.uid())
                   or (select private.is_super_admin())));
create policy employees_update on public.employees for update to authenticated
  using (private.can_edit_payroll(id))
  with check (private.can_edit_payroll(id)
              and (profile_id is distinct from (select auth.uid())
                   or (select private.is_super_admin())));
create policy employees_delete on public.employees for delete to authenticated
  using ((select private.is_super_admin()));

-- Working hours: staff enter their own; a manager or HR approves
grant select, insert, update, delete on public.working_hours to authenticated;
create policy hours_select on public.working_hours for select to authenticated
  using (employee_id = (select private.my_employee_id()) or private.manages(employee_id)
         or (select private.has_role('HR_FINANCE_MANAGER')));
create policy hours_own_insert on public.working_hours for insert to authenticated
  with check (employee_id = (select private.my_employee_id())
              and status in ('DRAFT', 'SUBMITTED'));
create policy hours_own_update on public.working_hours for update to authenticated
  using (employee_id = (select private.my_employee_id()) and status <> 'APPROVED')
  with check (employee_id = (select private.my_employee_id())
              and status in ('DRAFT', 'SUBMITTED'));
create policy hours_own_delete on public.working_hours for delete to authenticated
  using (employee_id = (select private.my_employee_id()) and status = 'DRAFT');
create policy hours_manager_review on public.working_hours for update to authenticated
  using (private.manages(employee_id) and status = 'SUBMITTED')
  with check (private.manages(employee_id) and status in ('APPROVED', 'REJECTED'));
create policy hours_hr on public.working_hours for all to authenticated
  using (private.can_edit_payroll(employee_id))
  with check (private.can_edit_payroll(employee_id));

-- Payslips: staff see their own once issued
grant select, insert, update, delete on public.payslips to authenticated;
create policy payslips_own on public.payslips for select to authenticated
  using (employee_id = (select private.my_employee_id()) and status = 'ISSUED');
create policy payslips_hr_read on public.payslips for select to authenticated
  using ((select private.has_role('HR_FINANCE_MANAGER')));
create policy payslips_hr_write on public.payslips for all to authenticated
  using (private.can_edit_payroll(employee_id))
  with check (private.can_edit_payroll(employee_id));

-- Incidents. Reporters can only fill in the four columns granted for insert.
-- They can read every column of their own incident, so sensitive notes belong in
-- an internal update, not in root_cause.
grant select, update on public.incidents to authenticated;
grant insert (category, title, description, reporter_id) on public.incidents to authenticated;
create policy incidents_select on public.incidents for select to authenticated
  using (reporter_id = (select auth.uid()) or private.can_see_incident(id)
         or (select private.has_role('SUPPORT_AGENT')));
create policy incidents_report on public.incidents for insert to authenticated
  with check (reporter_id = (select auth.uid()) or (select private.has_role('SUPPORT_AGENT')));
create policy incidents_staff on public.incidents for update to authenticated
  using ((select private.has_role('SUPPORT_AGENT')))
  with check ((select private.has_role('SUPPORT_AGENT')));

grant select, insert, delete on public.incident_affected_users to authenticated;
create policy affected_select on public.incident_affected_users for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('SUPPORT_AGENT')));
create policy affected_staff on public.incident_affected_users for all to authenticated
  using ((select private.has_role('SUPPORT_AGENT')))
  with check ((select private.has_role('SUPPORT_AGENT')));

-- The timeline is append-only for app users
grant select on public.incident_updates to authenticated;
grant insert (incident_id, body, new_status, is_internal) on public.incident_updates to authenticated;
create policy updates_select on public.incident_updates for select to authenticated
  using ((not is_internal and private.can_see_incident(incident_id))
         or (select private.has_role('SUPPORT_AGENT')));
create policy updates_reporter on public.incident_updates for insert to authenticated
  with check (private.reported_incident(incident_id) and author_id = (select auth.uid())
              and not is_internal and new_status is null);
create policy updates_staff on public.incident_updates for insert to authenticated
  with check ((select private.has_role('SUPPORT_AGENT')) and author_id = (select auth.uid()));

-- Notifications: created by the server, changed only through the functions above
grant select on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));
grant select on public.notification_deliveries to authenticated;
create policy deliveries_select on public.notification_deliveries for select to authenticated
  using ((select private.has_role('SUPPORT_AGENT')));

-- Function access
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.mark_notification_read(uuid),
  public.acknowledge_notification(uuid),
  public.set_employee_pii(uuid, text, text, text),
  public.get_employee_pii(uuid)
to authenticated;
grant execute on function public.purge_expired_checkins() to service_role;

-- -----------------------------------------------------------------------------
-- Default configuration
-- -----------------------------------------------------------------------------
insert into public.system_configs (key, value, description, is_public) values
  ('ai.default_model', '"gemini-3.5-flash-lite"', 'Model for routine requests', false),
  ('ai.fallback_model', '"gemini-3.8-flash"', 'Model for harder requests', false),
  ('ai.free_tier_daily_requests', '10', 'AI requests per free user per day', true),
  ('support.sla_minutes', '{"P1": 60, "P2": 240, "P3": 1440, "P4": 4320}',
     'Minutes from creation to SLA deadline, by severity', false),
  ('pricing.b2c', '{"currency": "GBP", "pro_monthly_minor": 799, "trip_pass_minor": 399}',
     'Displayed prices. Stripe stays the source of truth for charges', true),
  ('features.flags',
     '{"spot_camera": false, "vibe_map": false, "split_wallet": false, "wardrobe": false, "creator_deals": false}',
     'Feature switches read by the apps', true),
  ('security.require_mfa_for_staff', 'false',
     'When true, staff powers need a two-factor session. Turn on before launch', false);

-- -----------------------------------------------------------------------------
-- Live updates (RLS applies to subscribers)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.incidents, public.incident_updates, public.notifications;
  end if;
end $$;
