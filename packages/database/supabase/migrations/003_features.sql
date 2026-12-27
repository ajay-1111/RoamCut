-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- RoamCut: files, map places, passes, brand deals, payments, notifications,
-- payroll events and the executive figures.
--
-- Amounts are always worked out here from stored prices, never taken from an app.
-- =============================================================================

-- Functions below mention tables created further down. The tests call every one.
set check_function_bodies = off;

create type public.pass_status as enum ('PENDING', 'ACTIVE', 'USED', 'CANCELLED');
create type public.application_status as enum
  ('APPLIED', 'ACCEPTED', 'DECLINED', 'DELIVERED', 'PAID');
create type public.payment_purpose as enum
  ('BILL_SHARE', 'PRO', 'TRIP_PASS', 'FAST_PASS', 'DEAL');
create type public.payment_status as enum ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- Reads one setting, so changing it needs no release.
create function private.setting(name text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.system_configs where key = name;
$$;

-- -----------------------------------------------------------------------------
-- Profiles: plan expiry and the public media kit
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column tier_expires_at  timestamptz,
  add column handle           text unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  add column bio              text check (char_length(bio) <= 300),
  -- Numbers the creator typed in. The media kit labels them as self-reported.
  add column followers        jsonb not null default '{}'::jsonb
    check (jsonb_typeof(followers) = 'object' and length(followers::text) <= 300),
  add column media_kit_public boolean not null default false;

drop trigger profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'tier_expires_at', 'created_at', 'birth_date', 'guardian_id');

-- The plan someone has right now. An expired plan counts as FREE at once.
create function private.current_tier(person uuid) returns public.subscription_tier
language sql stable security definer set search_path = '' as $$
  select case when tier_expires_at is not null and tier_expires_at <= now()
              then 'FREE'::public.subscription_tier else tier end
  from public.profiles where id = person;
$$;

-- What a media kit link shows. Adults only, and only once they switch it on.
create function public.media_kit(kit_handle text)
returns table (display_name text, handle text, bio text, persona public.vibe_persona,
               followers jsonb, public_clips bigint, deals_done bigint)
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.handle, p.bio, p.persona, p.followers,
         (select count(*) from public.content_items c
          where c.author_id = p.id and c.visibility = 'PUBLIC'),
         (select count(*) from public.deal_applications d
          where d.creator_id = p.id and d.status in ('DELIVERED', 'PAID'))
  from public.profiles p
  where p.handle = lower(kit_handle) and p.media_kit_public
    and p.birth_date <= current_date - interval '18 years';
$$;

-- -----------------------------------------------------------------------------
-- Files: who owns each stored object. Keys are random, so they reveal nobody.
-- -----------------------------------------------------------------------------
create table public.files (
  key        text primary key check (char_length(key) <= 200),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('clip', 'checkin', 'wardrobe')),
  created_at timestamptz not null default now()
);
create index files_owner_idx on public.files (owner_id);

create function private.owns_file(file_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.files where key = file_key and owner_id = auth.uid());
$$;

-- Nobody can attach someone else's file to their own record.
create policy checkins_own_file on public.vibe_checkins as restrictive for insert to authenticated
  with check (private.owns_file(video_key));
create policy content_own_file on public.content_items as restrictive for insert to authenticated
  with check (video_key is null or private.owns_file(video_key));
create policy content_keep_file on public.content_items as restrictive for update to authenticated
  using (true)
  with check (video_key is null or private.owns_file(video_key) or (select private.is_super_admin()));
create policy wardrobe_own_file on public.wardrobe_items as restrictive for insert to authenticated
  with check (private.owns_file(image_key));

-- -----------------------------------------------------------------------------
-- Places on the map come from OpenStreetMap, which allows storing them
-- -----------------------------------------------------------------------------
-- Where a script came from when it is about a topic instead of a place.
alter table public.content_items add column topic text check (char_length(topic) <= 120);

alter table public.spots
  alter column google_place_id drop not null,
  add column osm_id text unique,
  add constraint spots_have_an_id check (google_place_id is not null or osm_id is not null);

-- True within about 25 km, or anywhere when no point is given.
create function private.is_near(spot public.spots, lat double precision, lng double precision)
returns boolean language sql immutable set search_path = '' as $$
  select lat is null or lng is null
      or (abs(spot.latitude - lat) < 0.23
          and abs(spot.longitude - lng) < 0.23 / greatest(cos(radians(lat)), 0.05));
$$;

-- People can report a clip or stop seeing its author, without learning who that is.
create table public.checkin_reports (
  checkin_id uuid not null references public.vibe_checkins (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id)
);
create index checkin_reports_user_idx on public.checkin_reports (user_id);
create table public.blocks (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  primary key (user_id, blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

-- Three separate reports hide a clip from everyone until support looks at it.
drop function public.live_checkins(uuid);
create function public.live_checkins(near_lat double precision default null, near_lng double precision default null)
returns table (id uuid, spot_id uuid, place text, latitude double precision, longitude double precision,
               video_key text, duration_seconds numeric, display_name text, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.spot_id, s.label, s.latitude, s.longitude, c.video_key, c.duration_seconds,
         case when c.show_name then p.display_name end, c.user_id = auth.uid()
  from public.vibe_checkins c
  join public.profiles p on p.id = c.user_id
  join public.spots s on s.id = c.spot_id
  where private.account_ready() and c.expires_at > now()
    and (c.visible_at <= now() or c.user_id = auth.uid())
    and private.is_near(s, near_lat, near_lng)
    and (select count(*) from public.checkin_reports r where r.checkin_id = c.id) < 3
    and not exists (select 1 from public.checkin_reports r where r.checkin_id = c.id and r.user_id = auth.uid())
    and not exists (select 1 from public.blocks b where b.user_id = auth.uid() and b.blocked_id = c.user_id)
  order by c.visible_at desc limit 100;
$$;

create function public.report_checkin(checkin uuid, reason text, block_author boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
begin
  select user_id into author from public.vibe_checkins where id = checkin;
  if author is null or author = auth.uid() or not private.account_ready() then
    raise exception 'This clip has gone' using errcode = 'P0002';
  end if;
  if block_author then
    insert into public.blocks values (auth.uid(), author) on conflict do nothing;
  end if;
  insert into public.checkin_reports (checkin_id, user_id) values (checkin, auth.uid()) on conflict do nothing;
  if found then
    insert into public.incidents (reporter_id, category, title, description, severity)
    values (auth.uid(), 'OTHER', 'Reported map clip', left(reason, 500) || ' [clip ' || checkin || ']', 'P2');
  end if;
end $$;

-- Support can take a clip down. Housekeeping deletes the file.
create policy checkins_support_delete on public.vibe_checkins for delete to authenticated
  using ((select private.has_role('SUPPORT_AGENT')));
create policy checkins_support_read on public.vibe_checkins for select to authenticated
  using ((select private.has_role('SUPPORT_AGENT')));

-- -----------------------------------------------------------------------------
-- Offers: passes, views and reports
-- -----------------------------------------------------------------------------
create table public.passes (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.b2b_campaigns (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  code        text not null unique,
  status      public.pass_status not null default 'ACTIVE',
  valid_on    date not null default current_date,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index passes_campaign_idx on public.passes (campaign_id, valid_on);
create index passes_user_idx on public.passes (user_id, created_at desc);
create unique index passes_one_a_day_idx on public.passes (campaign_id, user_id, valid_on)
  where status <> 'CANCELLED';

-- One row per person, offer and day, so refreshing the map cannot inflate a report.
create table public.campaign_views (
  campaign_id uuid not null references public.b2b_campaigns (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  day         date not null default current_date,
  opened      boolean not null default false,
  primary key (campaign_id, user_id, day)
);
create index campaign_views_user_idx on public.campaign_views (user_id);

-- Brands may aim a deal at small, medium or big creators. Empty means every size.
alter table public.b2b_campaigns
  add column min_followers integer check (min_followers >= 0),
  add column max_followers integer check (max_followers > 0),
  add constraint campaigns_follower_range check (max_followers is null or min_followers is null
                                                 or max_followers > min_followers);

-- Adds up the follower counts a creator typed in, ignoring anything that is not a number.
create function private.follower_total(counts jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum(case when value ~ '^[0-9]{1,10}$' then value::bigint end), 0)::bigint
  from jsonb_each_text(counts);
$$;

create function private.is_live(campaign public.b2b_campaigns) returns boolean
language sql stable set search_path = '' as $$
  select campaign.status = 'LIVE'
     and (campaign.starts_at is null or campaign.starts_at <= now())
     and (campaign.ends_at is null or campaign.ends_at > now());
$$;

create function private.random_code(size integer) returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  noise bytea := extensions.gen_random_bytes(size);
  code text := '';
begin
  for i in 0..size - 1 loop
    code := code || substr(letters, get_byte(noise, i) % 32 + 1, 1);
  end loop;
  return code;
end $$;

-- Passes already taken today. An unpaid one holds its place for 30 minutes.
create function private.passes_taken(campaign uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.passes
  where campaign_id = campaign and valid_on = current_date
    and (status in ('ACTIVE', 'USED')
         or (status = 'PENDING' and created_at > now() - interval '30 minutes'));
$$;

-- Live offers with the venue's name and position, for the map.
create function public.live_offers(near_lat double precision default null, near_lng double precision default null)
returns table (id uuid, kind public.campaign_kind, title text, terms text, price_minor bigint,
               discount_pct smallint, currency character(3), left_today bigint, business_name text,
               spot_id uuid, place text, latitude double precision, longitude double precision)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.title, c.terms, c.price_minor, c.discount_pct, c.currency,
         case when c.capacity is not null
              then greatest(c.capacity - private.passes_taken(c.id), 0) end,
         b.business_name, s.id, s.label, s.latitude, s.longitude
  from public.b2b_campaigns c
  join public.b2b_partners b on b.id = c.partner_id and b.verification = 'VERIFIED'
  join public.b2b_venues v on v.id = c.venue_id and v.verification = 'VERIFIED'
  join public.spots s on s.id = v.spot_id
  where private.account_ready() and private.is_live(c) and c.kind <> 'CREATOR_SPONSORSHIP'
    and private.is_near(s, near_lat, near_lng)
  order by c.created_at desc limit 200;
$$;

-- Notes that the caller saw or opened offers.
create function public.record_offer_views(campaigns uuid[], were_opened boolean default false)
returns void language sql security definer set search_path = '' as $$
  insert into public.campaign_views as v (campaign_id, user_id, opened)
  select c.id, auth.uid(), were_opened from public.b2b_campaigns c
  where c.id = any (campaigns[1:200]) and private.is_live(c) and private.account_ready()
  on conflict (campaign_id, user_id, day) do update set opened = v.opened or excluded.opened;
$$;

-- Creates a pass. The row lock stops two people taking the last one.
create function private.new_pass(campaign uuid, first_status public.pass_status) returns public.passes
language plpgsql security definer set search_path = '' as $$
declare
  offer public.b2b_campaigns;
  pass public.passes;
begin
  select * into offer from public.b2b_campaigns where id = campaign for update;
  if offer.id is null or not private.is_live(offer) or offer.kind = 'CREATOR_SPONSORSHIP' then
    raise exception 'This offer has ended' using errcode = 'P0002';
  end if;
  if not private.account_ready() then
    raise exception 'Finish setting up your account first' using errcode = '42501';
  end if;
  update public.passes set status = 'CANCELLED'
   where campaign_id = campaign and user_id = auth.uid() and status = 'PENDING';
  if exists (select 1 from public.passes where campaign_id = campaign and user_id = auth.uid()
             and valid_on = current_date and status in ('ACTIVE', 'USED')) then
    raise exception 'You already have this pass for today' using errcode = 'P0001';
  end if;
  if offer.capacity is not null and private.passes_taken(campaign) >= offer.capacity then
    raise exception 'Today''s passes have all gone' using errcode = 'P0001';
  end if;
  insert into public.passes (campaign_id, user_id, code, status)
  values (campaign, auth.uid(), private.random_code(12), first_status) returning * into pass;
  return pass;
end $$;

-- Takes a free pass. Paid ones start with start_payment().
create function public.claim_pass(campaign uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.b2b_campaigns where id = campaign
             and kind = 'SKIP_THE_LINE' and coalesce(price_minor, 0) > 0) then
    raise exception 'This pass needs a payment' using errcode = '22023';
  end if;
  return (private.new_pass(campaign, 'ACTIVE')).id;
end $$;

-- Venue staff check a pass at the door. Each one works once, on its own day.
create function public.redeem_pass(pass_code text)
returns table (title text, holder text, discount_pct smallint)
language plpgsql security definer set search_path = '' as $$
declare
  found_pass public.passes;
  offer public.b2b_campaigns;
begin
  select p.* into found_pass from public.passes p
   where p.code = upper(regexp_replace(pass_code, '[^A-Za-z0-9]', '', 'g')) for update;
  select * into offer from public.b2b_campaigns c where c.id = found_pass.campaign_id;
  -- The same answer for "no such pass" and "another venue's pass" gives nothing away.
  if offer.id is null or not private.owns_partner(offer.partner_id) then
    raise exception 'This is not one of your passes' using errcode = 'P0002';
  elsif found_pass.status = 'USED' then
    raise exception 'Already used at %',
      to_char(found_pass.used_at at time zone 'Europe/London', 'HH24:MI') using errcode = 'P0001';
  elsif found_pass.status <> 'ACTIVE' then
    raise exception 'This pass has not been paid for or was cancelled' using errcode = 'P0001';
  elsif found_pass.valid_on <> current_date then
    raise exception 'This pass was for %', to_char(found_pass.valid_on, 'DD Mon') using errcode = 'P0001';
  end if;
  update public.passes set status = 'USED', used_at = now() where id = found_pass.id;
  return query select offer.title, coalesce(p.display_name, 'Guest'), offer.discount_pct
    from public.profiles p where p.id = found_pass.user_id;
end $$;

-- -----------------------------------------------------------------------------
-- Brand deals
-- -----------------------------------------------------------------------------
create table public.deal_applications (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.b2b_campaigns (id) on delete cascade,
  creator_id   uuid not null references public.profiles (id) on delete cascade,
  pitch        text not null check (char_length(pitch) between 1 and 1000),
  status       public.application_status not null default 'APPLIED',
  delivery_url text check (delivery_url ~ '^https://' and char_length(delivery_url) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (campaign_id, creator_id)
);
create index deal_applications_creator_idx on public.deal_applications (creator_id);
create trigger deal_applications_touch before update on public.deal_applications
  for each row execute function private.touch_updated_at();
create trigger deal_applications_audit after insert or update or delete on public.deal_applications
  for each row execute function private.audit_row();

-- Paid briefs an adult can apply for, with where their own application stands.
create function public.open_deals()
returns table (id uuid, title text, brief text, terms text, budget_minor bigint, currency character(3),
               business_name text, ends_at timestamptz, application_id uuid,
               application_status public.application_status, min_followers integer,
               max_followers integer, fits boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.title, c.brief, c.terms, c.budget_minor, c.currency, b.business_name, c.ends_at,
         a.id, a.status, c.min_followers, c.max_followers,
         private.follower_total(me.followers) >= coalesce(c.min_followers, 0)
           and private.follower_total(me.followers) <= coalesce(c.max_followers, 2147483647)
  from public.b2b_campaigns c
  join public.profiles me on me.id = auth.uid()
  join public.b2b_partners b on b.id = c.partner_id and b.verification = 'VERIFIED'
  left join public.deal_applications a on a.campaign_id = c.id and a.creator_id = auth.uid()
  where private.age_at_least(18) and c.kind = 'CREATOR_SPONSORSHIP'
    and (private.is_live(c) or a.id is not null)
  order by 13 desc, c.created_at desc limit 100;
$$;

create function public.apply_to_deal(campaign uuid, pitch_text text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if not private.age_at_least(18) then
    raise exception 'Brand deals are for over 18s' using errcode = '42501';
  end if;
  if not exists (select 1 from public.b2b_campaigns c where c.id = campaign
                 and c.kind = 'CREATOR_SPONSORSHIP' and private.is_live(c)) then
    raise exception 'This deal has closed' using errcode = 'P0002';
  end if;
  insert into public.deal_applications (campaign_id, creator_id, pitch)
  values (campaign, auth.uid(), trim(pitch_text)) returning id into new_id;
  return new_id;
end $$;

-- The creators who applied to one business, with their public details only.
create function public.partner_applicants(partner uuid)
returns table (id uuid, campaign_id uuid, deal text, budget_minor bigint, currency character(3),
               creator text, handle text, bio text, followers jsonb, pitch text,
               status public.application_status, delivery_url text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, c.id, c.title, c.budget_minor, c.currency, coalesce(p.display_name, 'Creator'),
         case when p.media_kit_public then p.handle end,
         case when p.media_kit_public then p.bio end,
         case when p.media_kit_public then p.followers else '{}'::jsonb end,
         a.pitch, a.status, a.delivery_url, a.created_at
  from public.deal_applications a
  join public.b2b_campaigns c on c.id = a.campaign_id
  join public.profiles p on p.id = a.creator_id
  where c.partner_id = partner and private.owns_partner(partner)
  order by a.created_at desc limit 200;
$$;

create function public.answer_application(application uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.deal_applications a
     set status = case when accept then 'ACCEPTED' else 'DECLINED' end::public.application_status
    from public.b2b_campaigns c
   where a.id = application and c.id = a.campaign_id and a.status = 'APPLIED'
     and private.owns_partner(c.partner_id);
  if not found then
    raise exception 'This application was already answered' using errcode = 'P0002';
  end if;
end $$;

create function public.deliver_deal(application uuid, url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.deal_applications set status = 'DELIVERED', delivery_url = trim(url)
   where id = application and creator_id = auth.uid() and status in ('ACCEPTED', 'DELIVERED');
  if not found then
    raise exception 'This deal is not waiting for a link' using errcode = 'P0002';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Payments: the revenue ledger. Written only by the server.
-- -----------------------------------------------------------------------------
create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  purpose      public.payment_purpose not null,
  -- Null for a friend who pays a bill without an account, and after an account is deleted.
  payer_id     uuid references public.profiles (id) on delete set null,
  payee_id     uuid references public.profiles (id) on delete set null,
  -- The bill share, pass or application this pays for. The user for a plan.
  subject_id   uuid not null,
  description  text not null,
  amount_minor bigint not null check (amount_minor > 0),
  -- RoamCut's part of a payment that goes to somebody else.
  fee_minor    bigint not null default 0 check (fee_minor >= 0),
  currency     char(3) not null check (currency ~ '^[A-Z]{3}$'),
  status       public.payment_status not null default 'PENDING',
  provider     text,
  provider_id  text,
  page_url     text,
  created_at   timestamptz not null default now(),
  paid_at      timestamptz,
  check (fee_minor <= amount_minor),
  unique (provider, provider_id)
);
create index payments_payer_idx on public.payments (payer_id, created_at desc);
create index payments_payee_idx on public.payments (payee_id, created_at desc);
create index payments_subject_idx on public.payments (subject_id);
create index payments_paid_idx on public.payments (paid_at) where status = 'PAID';
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function private.audit_row();

create table public.payout_accounts (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  provider   text not null,
  account_id text not null,
  ready      boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);
create table public.subscriptions (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  provider        text not null,
  subscription_id text not null unique,
  active          boolean not null default true,
  updated_at      timestamptz not null default now()
);
alter table public.split_bill_participants
  add column pay_token uuid not null unique default gen_random_uuid();

create function private.fee_for(amount bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select round(amount * least(greatest(coalesce(
    (private.setting('payments.platform_fee_percent') #>> '{}')::numeric, 0), 0), 50) / 100)::bigint;
$$;

-- Prepares a payment by the signed-in person and works out the price.
create function public.start_payment(what public.payment_purpose, subject uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  prices jsonb := private.setting('pricing.b2c');
  offer public.b2b_campaigns;
  application public.deal_applications;
  pass public.passes;
  new_id uuid;
begin
  if not private.age_at_least(16) then
    raise exception 'Payments are off for under 16s' using errcode = '42501';
  end if;
  if what = 'PRO' and exists (select 1 from public.subscriptions where user_id = auth.uid() and active) then
    raise exception 'You already have Pro' using errcode = 'P0001';
  end if;
  if what = 'TRIP_PASS' and private.current_tier(auth.uid()) = 'PRO' then
    raise exception 'Pro already includes everything in a Trip Pass' using errcode = 'P0001';
  end if;
  if what in ('PRO', 'TRIP_PASS') then
    insert into public.payments (purpose, payer_id, subject_id, description, amount_minor, currency)
    values (what, auth.uid(), auth.uid(),
            case when what = 'PRO' then 'RoamCut Pro, monthly' else 'RoamCut Trip Pass' end,
            (prices ->> case when what = 'PRO' then 'pro_monthly_minor' else 'trip_pass_minor' end)::bigint,
            prices ->> 'currency')
    returning id into new_id;
  elsif what = 'FAST_PASS' then
    select * into offer from public.b2b_campaigns where id = subject;
    if coalesce(offer.price_minor, 0) = 0 then
      raise exception 'This pass is free' using errcode = '22023';
    end if;
    -- Going back to a page that is still open must not start a second payment.
    select m.id into new_id from public.payments m join public.passes p on p.id = m.subject_id
     where p.campaign_id = subject and p.user_id = auth.uid() and p.status = 'PENDING'
       and m.status = 'PENDING' and m.amount_minor = offer.price_minor
       and p.created_at > now() - interval '25 minutes' limit 1;
    if new_id is not null then return new_id; end if;
    pass := private.new_pass(subject, 'PENDING');
    insert into public.payments (purpose, payer_id, payee_id, subject_id, description, amount_minor, fee_minor, currency)
    select what, auth.uid(), b.owner_id, pass.id, offer.title, offer.price_minor,
           private.fee_for(offer.price_minor), offer.currency
      from public.b2b_partners b where b.id = offer.partner_id returning id into new_id;
  elsif what = 'DEAL' then
    select * into application from public.deal_applications where id = subject for update;
    select * into offer from public.b2b_campaigns where id = application.campaign_id;
    if offer.id is null or not private.owns_partner(offer.partner_id) or application.status <> 'DELIVERED' then
      raise exception 'This deal is not ready to pay' using errcode = '42501';
    end if;
    if coalesce(offer.budget_minor, 0) = 0 then
      raise exception 'Add a budget to this deal first' using errcode = '22023';
    end if;
    select id into new_id from public.payments
     where subject_id = subject and purpose = 'DEAL' and status = 'PENDING'
       and created_at > now() - interval '20 hours' limit 1;
    if new_id is null then
      insert into public.payments (purpose, payer_id, payee_id, subject_id, description, amount_minor, fee_minor, currency)
      values (what, auth.uid(), application.creator_id, subject, offer.title, offer.budget_minor,
              private.fee_for(offer.budget_minor), offer.currency) returning id into new_id;
    end if;
  else
    raise exception 'Bill shares are paid from their own link' using errcode = '22023';
  end if;
  return new_id;
end $$;

-- What a friend sees before paying: enough to recognise the bill and nothing more.
create function public.bill_share(token uuid)
returns table (title text, owner_name text, name text, amount_minor bigint, currency character(3), paid boolean)
language sql stable security definer set search_path = '' as $$
  select b.title, coalesce(p.display_name, 'A friend'), s.name, s.share_minor, b.settle_currency,
         s.paid_at is not null
  from public.split_bill_participants s
  join public.split_bills b on b.id = s.split_bill_id and b.status <> 'CANCELLED'
  join public.profiles p on p.id = b.owner_id
  where s.pay_token = token;
$$;

-- Server only: prepares a friend's share, reusing a page that is still open so nobody pays twice.
create function public.start_bill_payment(token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  share public.split_bill_participants;
  bill public.split_bills;
  new_id uuid;
begin
  select * into share from public.split_bill_participants where pay_token = token for update;
  select * into bill from public.split_bills where id = share.split_bill_id;
  if bill.id is null or bill.status = 'CANCELLED' then
    raise exception 'This link does not work any more' using errcode = 'P0002';
  elsif share.paid_at is not null or share.share_minor = 0 then
    raise exception 'This share is already paid' using errcode = 'P0001';
  end if;
  select id into new_id from public.payments
   where subject_id = share.id and purpose = 'BILL_SHARE' and status = 'PENDING'
     and amount_minor = share.share_minor and created_at > now() - interval '20 hours' limit 1;
  if new_id is null then
    insert into public.payments (purpose, payer_id, payee_id, subject_id, description, amount_minor, currency)
    values ('BILL_SHARE', share.user_id, bill.owner_id, share.id, bill.title, share.share_minor, bill.settle_currency)
    returning id into new_id;
  end if;
  return new_id;
end $$;

-- -----------------------------------------------------------------------------
-- Notifications: one place turns events into messages, using editable templates
-- -----------------------------------------------------------------------------
create table public.push_tokens (
  token      text primary key check (char_length(token) between 10 and 200),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.notification_deliveries
  add column attempts    integer not null default 0,
  add column next_try_at timestamptz not null default now();
create index deliveries_queue_idx on public.notification_deliveries (next_try_at)
  where status = 'QUEUED';

-- Fills {placeholders} in the template named in system_configs and adds the message.
create function private.notify(
  person uuid, template text, details jsonb default '{}', incident uuid default null, payslip uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  chosen jsonb := private.setting('notifications.templates') -> template;
  heading text := coalesce(chosen ->> 'title', 'RoamCut');
  message text := coalesce(chosen ->> 'body', '');
  field record;
begin
  if person is null or coalesce((chosen ->> 'off')::boolean, chosen is null) then
    return;
  end if;
  for field in select * from jsonb_each_text(details) loop
    heading := replace(heading, '{' || field.key || '}', coalesce(field.value, ''));
    message := replace(message, '{' || field.key || '}', coalesce(field.value, ''));
  end loop;
  insert into public.notifications (user_id, title, body, data, channels, requires_acknowledgement, incident_id, payslip_id)
  values (person, heading, message, jsonb_build_object('template', template),
          array(select jsonb_array_elements_text(coalesce(chosen -> 'channels', '["in_app"]'))::public.notification_channel),
          coalesce((chosen ->> 'confirm')::boolean, false), incident, payslip);
end $$;

create function private.queue_deliveries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notification_deliveries (notification_id, channel)
  select new.id, c from unnest(new.channels) c where c <> 'in_app';
  return null;
end $$;
create trigger notifications_queue after insert on public.notifications
  for each row execute function private.queue_deliveries();

-- Server only: hands out messages to send. Several servers can run this at once.
create function public.claim_deliveries(batch integer default 50)
returns table (id uuid, channel public.notification_channel, title text, body text, email text, tokens text[])
language sql security definer set search_path = '' as $$
  with due as (
    select d.id from public.notification_deliveries d
    where d.status = 'QUEUED' and d.next_try_at <= now()
    order by d.next_try_at limit batch for update skip locked
  ), taken as (
    update public.notification_deliveries d
       set attempts = d.attempts + 1, updated_at = now(),
           next_try_at = now() + make_interval(mins => (2 ^ least(d.attempts + 1, 10))::integer)
      from due where d.id = due.id
    returning d.id, d.channel, d.notification_id
  )
  select t.id, t.channel, n.title, n.body, u.email::text,
         array(select p.token from public.push_tokens p where p.user_id = n.user_id)
  from taken t join public.notifications n on n.id = t.notification_id
  join auth.users u on u.id = n.user_id;
$$;

-- Server only: records what happened. After five failures it stops trying.
create function public.finish_delivery(delivery uuid, sent boolean, problem text default null)
returns void language sql security definer set search_path = '' as $$
  update public.notification_deliveries
     set status = case when sent then 'SENT' when attempts >= 5 then 'FAILED' else 'QUEUED' end::public.delivery_status,
         error = left(problem, 300), updated_at = now()
   where id = delivery and status = 'QUEUED';
$$;

create function public.save_push_token(device_token text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_tokens as t (token, user_id) values (device_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
$$;
create function public.drop_push_token(device_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = device_token and user_id = auth.uid();
$$;

-- Events ---------------------------------------------------------------------
create or replace function private.apply_incident_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ticket public.incidents;
  person uuid;
begin
  if new.new_status is not null then
    update public.incidents set status = new.new_status where id = new.incident_id;
  end if;
  if new.is_internal then
    return null;
  end if;
  select * into ticket from public.incidents where id = new.incident_id;
  for person in
    select ticket.reporter_id where new.author_id is distinct from ticket.reporter_id
    union select a.user_id from public.incident_affected_users a where a.incident_id = ticket.id
    union select ticket.assignee_id where new.author_id is not distinct from ticket.reporter_id
  loop
    if person is distinct from new.author_id then
      perform private.notify(person,
        case when new.new_status = 'RESOLVED' then 'incident_resolved' else 'incident_update' end,
        jsonb_build_object('title', ticket.title, 'message', new.body,
          'status', lower(replace(ticket.status::text, '_', ' '))), ticket.id);
    end if;
  end loop;
  return null;
end $$;

create function private.on_payslip() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(e.profile_id, 'payslip_issued',
    jsonb_build_object('period', to_char(new.period_start, 'FMMonth YYYY')), null, new.id)
  from public.employees e where e.id = new.employee_id;
  return null;
end $$;
create trigger payslips_notify after update on public.payslips
  for each row when (new.status = 'ISSUED' and old.status is distinct from new.status)
  execute function private.on_payslip();

-- Approving a business opens the partner portal to its owner.
create function private.on_partner_verified() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.verification = 'VERIFIED' then
    update public.profiles set role = 'B2B_PARTNER' where id = new.owner_id and role = 'B2C_USER';
  end if;
  perform private.notify(new.owner_id,
    case new.verification when 'VERIFIED' then 'partner_verified' else 'partner_rejected' end,
    jsonb_build_object('business', new.business_name));
  return null;
end $$;
create trigger b2b_partners_verified after update on public.b2b_partners
  for each row when (new.verification is distinct from old.verification and new.verification <> 'PENDING')
  execute function private.on_partner_verified();

create function private.on_application() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  deal text;
  business uuid;
begin
  select c.title, b.owner_id into deal, business from public.b2b_campaigns c
    join public.b2b_partners b on b.id = c.partner_id where c.id = new.campaign_id;
  if tg_op = 'INSERT' then
    perform private.notify(business, 'deal_applied', jsonb_build_object('deal', deal));
  elsif new.status is distinct from old.status then
    if new.status = 'DELIVERED' then
      perform private.notify(business, 'deal_delivered', jsonb_build_object('deal', deal));
    elsif new.status in ('ACCEPTED', 'DECLINED') then
      perform private.notify(new.creator_id, 'deal_' || lower(new.status::text), jsonb_build_object('deal', deal));
    end if;
  end if;
  return null;
end $$;
create trigger deal_applications_notify after insert or update on public.deal_applications
  for each row execute function private.on_application();

-- Payments, continued: what each paid item unlocks ----------------------------
create function private.shown_money(minor bigint, code text) returns text
language sql immutable set search_path = '' as $$
  select code || ' ' || to_char(minor / 100.0, 'FM999G999G990D00');
$$;

-- Server only: marks a payment paid and unlocks what it bought. Safe to call twice.
create function public.settle_payment(payment uuid, subscription text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  paid public.payments;
begin
  update public.payments set status = 'PAID', paid_at = now()
   where id = payment and status in ('PENDING', 'FAILED') returning * into paid;
  if paid.id is null then
    return false;
  end if;
  if paid.purpose = 'BILL_SHARE' then
    update public.split_bill_participants set paid_at = now() where id = paid.subject_id;
    update public.split_bills b set status = 'SETTLED'
     where b.id = (select split_bill_id from public.split_bill_participants where id = paid.subject_id)
       and b.status = 'OPEN' and not exists (
         select 1 from public.split_bill_participants s
         where s.split_bill_id = b.id and s.paid_at is null and s.share_minor > 0
           and s.user_id is distinct from b.owner_id);
  elsif paid.purpose = 'TRIP_PASS' then
    -- A Pro member keeps Pro. Trip Pass time adds up if it is bought twice.
    update public.profiles set
      tier_expires_at = greatest(now(), case when tier = 'TRIP_PASS' then tier_expires_at end)
        + make_interval(days => coalesce((private.setting('pricing.b2c') ->> 'trip_pass_days')::integer, 14)),
      tier = 'TRIP_PASS'
    where id = paid.payer_id and private.current_tier(id) <> 'PRO';
  elsif paid.purpose = 'PRO' then
    -- Three spare days cover a renewal that is slow to clear.
    update public.profiles set tier = 'PRO', tier_expires_at = now() + interval '1 month 3 days'
     where id = paid.payer_id;
    if subscription is not null and paid.payer_id is not null then
      insert into public.subscriptions (user_id, provider, subscription_id)
      values (paid.payer_id, paid.provider, subscription)
      on conflict (user_id) do update set provider = excluded.provider,
        subscription_id = excluded.subscription_id, active = true, updated_at = now();
    end if;
  elsif paid.purpose = 'FAST_PASS' then
    -- valid_on moves to today in case the payment crossed midnight.
    update public.passes p set status = 'ACTIVE', valid_on = current_date
     where p.id = paid.subject_id and not exists (
       select 1 from public.passes other where other.campaign_id = p.campaign_id
         and other.user_id = p.user_id and other.id <> p.id
         and other.valid_on = current_date and other.status <> 'CANCELLED');
    if not found then
      insert into public.incidents (reporter_id, category, title, description, severity)
      values (paid.payer_id, 'PAYMENT', 'Refund needed: a pass was paid for twice',
              'Payment ' || paid.id, 'P2');
    end if;
  elsif paid.purpose = 'DEAL' then
    update public.deal_applications set status = 'PAID' where id = paid.subject_id;
  end if;
  perform private.notify(paid.payee_id, 'payment_received', jsonb_build_object(
    'amount', private.shown_money(paid.amount_minor - paid.fee_minor, paid.currency), 'item', paid.description));
  perform private.notify(paid.payer_id, 'payment_made', jsonb_build_object(
    'amount', private.shown_money(paid.amount_minor, paid.currency), 'item', paid.description));
  return true;
end $$;

-- Server only: a monthly renewal arrived for a subscription.
create function public.renew_subscription(subscription text, invoice text, amount bigint, code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner public.subscriptions;
begin
  select * into owner from public.subscriptions s where s.subscription_id = subscription;
  if owner.user_id is null then return; end if;
  insert into public.payments (purpose, payer_id, subject_id, description, amount_minor, currency, status, provider, provider_id, paid_at)
  values ('PRO', owner.user_id, owner.user_id, 'RoamCut Pro, monthly', amount, upper(code), 'PAID', owner.provider, invoice, now())
  on conflict (provider, provider_id) do nothing;
  if found then
    update public.profiles set tier = 'PRO', tier_expires_at = now() + interval '1 month 3 days'
     where id = owner.user_id;
  end if;
end $$;

-- Server only: a subscription ended. Paid time is kept until it runs out.
create function public.end_subscription(subscription text) returns void
language sql security definer set search_path = '' as $$
  update public.subscriptions set active = false, updated_at = now() where subscription_id = subscription;
$$;

-- Server only: money was returned, so take back what it unlocked.
create function public.refund_payment(payment uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  back public.payments;
begin
  update public.payments set status = 'REFUNDED' where id = payment and status = 'PAID' returning * into back;
  if back.id is null then return false; end if;
  if back.purpose = 'BILL_SHARE' then
    update public.split_bill_participants set paid_at = null where id = back.subject_id;
    update public.split_bills set status = 'OPEN' where status = 'SETTLED'
      and id = (select split_bill_id from public.split_bill_participants where id = back.subject_id);
  elsif back.purpose in ('PRO', 'TRIP_PASS') then
    update public.profiles set tier = 'FREE', tier_expires_at = null where id = back.payer_id;
  elsif back.purpose = 'FAST_PASS' then
    update public.passes set status = 'CANCELLED' where id = back.subject_id and status = 'ACTIVE';
  elsif back.purpose = 'DEAL' then
    update public.deal_applications set status = 'DELIVERED' where id = back.subject_id;
  end if;
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- AI spend and the daily allowance
-- -----------------------------------------------------------------------------
create table public.ai_calls (
  id            bigint generated always as identity primary key,
  user_id       uuid references public.profiles (id) on delete set null,
  kind          text not null,
  model         text not null,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  -- Millionths of a US dollar, from the prices in providers.toml.
  cost_micros   bigint not null default 0,
  created_at    timestamptz not null default now()
);
create index ai_calls_time_idx on public.ai_calls (created_at);
create index ai_calls_user_idx on public.ai_calls (user_id);

create or replace function public.consume_ai_request() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  allowance integer;
  total integer;
begin
  if not private.account_ready() then
    raise exception 'Finish setting up your account first' using errcode = '42501';
  end if;
  -- Google's terms do not allow Gemini in products for under 18s.
  if not private.age_at_least(coalesce((private.setting('ai.minimum_age') #>> '{}')::integer, 18)) then
    raise exception 'AI writing is for over 18s' using errcode = '42501';
  end if;
  allowance := (private.setting(case when private.current_tier(auth.uid()) = 'FREE'
    then 'ai.free_tier_daily_requests' else 'ai.paid_daily_requests' end) #>> '{}')::integer;
  insert into public.ai_usage as u (user_id, used) values (auth.uid(), 1)
  on conflict (user_id, day) do update set used = u.used + 1
    where u.used < coalesce(allowance, 0)
  returning used into total;
  if total is null or total > coalesce(allowance, 0) then
    raise exception 'Daily AI limit reached' using errcode = 'P0001';
  end if;
  return allowance - total;
end $$;

-- -----------------------------------------------------------------------------
-- Reports
-- -----------------------------------------------------------------------------
create function public.partner_report(partner uuid, days integer default 7)
returns table (seen bigint, opened bigint, taken bigint, used bigint, clips bigint,
               income_minor bigint, deals_minor bigint)
language sql stable security definer set search_path = '' as $$
  with mine as (select id, venue_id from public.b2b_campaigns
                where partner_id = partner and private.owns_partner(partner)),
       since as (select current_date - greatest(least(days, 90), 1) + 1 as day)
  select
    (select count(*) from public.campaign_views v, since where v.campaign_id in (select id from mine) and v.day >= since.day),
    (select count(*) from public.campaign_views v, since where v.campaign_id in (select id from mine) and v.day >= since.day and v.opened),
    (select count(*) from public.passes p, since where p.campaign_id in (select id from mine) and p.valid_on >= since.day and p.status in ('ACTIVE', 'USED')),
    (select count(*) from public.passes p, since where p.campaign_id in (select id from mine) and p.valid_on >= since.day and p.status = 'USED'),
    (select count(*) from public.vibe_checkins k join public.b2b_venues n on n.spot_id = k.spot_id
      where n.partner_id = partner and n.verification = 'VERIFIED' and private.owns_partner(partner) and k.visible_at <= now()),
    (select coalesce(sum(m.amount_minor - m.fee_minor), 0)::bigint from public.payments m, since
      where m.purpose = 'FAST_PASS' and m.status = 'PAID' and m.paid_at >= since.day
        and m.subject_id in (select p.id from public.passes p where p.campaign_id in (select id from mine))),
    (select coalesce(sum(m.amount_minor), 0)::bigint from public.payments m, since
      where m.purpose = 'DEAL' and m.status = 'PAID' and m.paid_at >= since.day
        and m.subject_id in (select a.id from public.deal_applications a where a.campaign_id in (select id from mine)));
$$;

-- Everything on the executive screen, one row per day. RoamCut's own income is
-- plans plus fees; money that belongs to partners and creators is never counted.
create function public.executive_days(first_day date, last_day date)
returns table (day date, new_users bigint, active_users bigint, content bigint, checkins bigint,
               b2c_minor bigint, b2b_minor bigint, ai_calls bigint, ai_micros bigint, incidents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if last_day - first_day not between 0 and 366 then
    raise exception 'Choose up to a year' using errcode = '22023';
  end if;
  return query
  select d::date,
    (select count(*) from public.profiles p where p.created_at::date = d::date),
    (select count(*) from public.activity_days a where a.day = d::date),
    (select count(*) from public.content_items c where c.created_at::date = d::date),
    (select count(*) from public.files f where f.kind = 'checkin' and f.created_at::date = d::date),
    (select coalesce(sum(m.amount_minor), 0)::bigint from public.payments m
      where m.status = 'PAID' and m.purpose in ('PRO', 'TRIP_PASS') and m.paid_at::date = d::date),
    (select coalesce(sum(m.fee_minor), 0)::bigint from public.payments m
      where m.status = 'PAID' and m.paid_at::date = d::date),
    (select count(*) from public.ai_calls i where i.created_at::date = d::date),
    (select coalesce(sum(i.cost_micros), 0)::bigint from public.ai_calls i where i.created_at::date = d::date),
    (select count(*) from public.incidents i where i.created_at::date = d::date)
  from generate_series(first_day, last_day, interval '1 day') d;
end $$;

-- One row per person per day they open the app, and nothing about what they did.
create table public.activity_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null default current_date,
  primary key (user_id, day)
);
create index activity_days_day_idx on public.activity_days (day);
create function public.mark_active() returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_days (user_id) select id from public.profiles where id = auth.uid()
  on conflict do nothing;
$$;

-- Totals for the same screen that are not per day.
create function public.executive_now()
returns table (users bigint, monthly_users bigint, paying bigint, partners bigint, open_incidents bigint,
               late_incidents bigint, payroll_minor bigint, roles jsonb, tiers jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.profiles),
    (select count(distinct a.user_id) from public.activity_days a where a.day > current_date - 30),
    (select count(*) from public.profiles p where private.current_tier(p.id) <> 'FREE'),
    (select count(*) from public.b2b_partners b where b.verification = 'VERIFIED'),
    (select count(*) from public.incidents i where i.status not in ('RESOLVED', 'CLOSED')),
    (select count(*) from public.incidents i where i.status not in ('RESOLVED', 'CLOSED') and i.sla_due_at < now()),
    (select coalesce(sum(s.gross_minor), 0)::bigint from public.payslips s
      where s.status = 'ISSUED' and s.pay_date > current_date - 31),
    (select jsonb_object_agg(r.role, r.n) from (select p.role, count(*) n from public.profiles p group by 1) r),
    (select jsonb_object_agg(t.tier, t.n) from (select private.current_tier(p.id) tier, count(*) n from public.profiles p group by 1) t);
end $$;

-- Finds people by email or name so an administrator can change a role.
create function public.find_people(search text)
returns table (id uuid, email text, display_name text, role public.user_role, tier public.subscription_tier, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role('HR_FINANCE_MANAGER', 'SUPPORT_AGENT') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if char_length(trim(search)) < 3 then return; end if;
  return query select p.id, u.email::text, p.display_name, p.role, private.current_tier(p.id), p.created_at
    from public.profiles p join auth.users u on u.id = p.id
    where strpos(lower(u.email), lower(trim(search))) > 0
       or strpos(lower(coalesce(p.display_name, '')), lower(trim(search))) > 0
    order by u.email limit 20;
end $$;

-- Names of the people the caller manages, without their pay.
create function public.my_team() returns table (id uuid, full_name text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.full_name from public.employees e where private.manages(e.id) order by 2;
$$;

-- Staff who can be given an incident.
create function public.support_staff() returns table (id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(p.display_name, 'Staff') from public.profiles p
  where private.has_role('SUPPORT_AGENT') and p.role in ('SUPPORT_AGENT', 'SUPER_ADMIN') order by 2;
$$;

-- -----------------------------------------------------------------------------
-- Housekeeping, run by the server
-- -----------------------------------------------------------------------------
-- Raises a system incident when support time runs out or AI spend passes its limit.
create function public.raise_alerts() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  raised integer := 0;
  limit_usd numeric := (private.setting('alerts.ai_daily_usd') #>> '{}')::numeric;
  spent numeric;
  late record;
begin
  select coalesce(sum(cost_micros), 0) / 1000000.0 into spent from public.ai_calls where created_at >= current_date;
  if limit_usd is not null and spent > limit_usd and not exists (
    select 1 from public.incidents where category = 'SYSTEM_ALERT' and title = 'AI spend is over its daily limit'
      and created_at >= current_date) then
    insert into public.incidents (reporter_id, category, title, description, severity)
    values (null, 'SYSTEM_ALERT', 'AI spend is over its daily limit',
            format('Spent $%s today. The limit is $%s.', round(spent, 2), limit_usd), 'P2');
    raised := raised + 1;
  end if;
  for late in
    select i.id, i.title, i.assignee_id from public.incidents i
    where i.status not in ('RESOLVED', 'CLOSED') and i.sla_due_at < now() and not i.late_alert
    for update skip locked
  loop
    update public.incidents set late_alert = true where id = late.id;
    perform private.notify(p.id, 'incident_late', jsonb_build_object('title', late.title), late.id)
      from public.profiles p
      where p.id = late.assignee_id or (late.assignee_id is null and p.role = 'SUPPORT_AGENT');
    raised := raised + 1;
  end loop;
  return raised;
end $$;
alter table public.incidents add column late_alert boolean not null default false;

-- Server only: removes expired check-ins and returns the files to delete.
create or replace function public.purge_expired_checkins() returns setof text
language sql security definer set search_path = '' as $$
  with gone as (delete from public.vibe_checkins where expires_at < now() returning video_key),
       old_views as (delete from public.campaign_views where day < current_date - 90),
       old_days as (delete from public.activity_days where day < current_date - 400)
  select video_key from gone;
$$;

-- Server only: stored files that nothing uses any more. Map clips go an hour after
-- they expire; other files get two days, so an edit in progress is safe.
create function public.unused_files() returns setof text
language sql stable security definer set search_path = '' as $$
  select f.key from public.files f
  where (f.kind = 'checkin' and f.created_at < now() - interval '13 hours')
     or (f.kind = 'clip' and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.content_items c where c.video_key = f.key))
     or (f.kind = 'wardrobe' and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.wardrobe_items w where w.image_key = f.key))
  order by f.created_at limit 100;
$$;
create index content_items_video_idx on public.content_items (video_key);
create index wardrobe_items_image_idx on public.wardrobe_items (image_key);

-- Everything RoamCut holds about the caller, for a data request.
create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('email', u.email) from auth.users u where u.id = auth.uid()),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'content', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.content_items c where c.author_id = auth.uid()),
    'checkins', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.vibe_checkins c where c.user_id = auth.uid()),
    'files', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.files f where f.owner_id = auth.uid()),
    'bills', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.split_bills b where b.owner_id = auth.uid()),
    'bill_shares', (select coalesce(jsonb_agg(to_jsonb(s) - 'pay_token'), '[]') from public.split_bill_participants s
                    where s.user_id = auth.uid() or private.owns_split_bill(s.split_bill_id)),
    'wardrobe', (select coalesce(jsonb_agg(to_jsonb(w)), '[]') from public.wardrobe_items w where w.user_id = auth.uid()),
    'blocked_people', (select count(*) from public.blocks b where b.user_id = auth.uid()),
    'passes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.passes x where x.user_id = auth.uid()),
    'offer_views', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.campaign_views x where x.user_id = auth.uid()),
    'deals', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.deal_applications d where d.creator_id = auth.uid()),
    'payments', (select coalesce(jsonb_agg(to_jsonb(m) - 'page_url'), '[]') from public.payments m where auth.uid() in (m.payer_id, m.payee_id)),
    'businesses', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.b2b_partners b where b.owner_id = auth.uid()),
    'incidents', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.incidents i where i.reporter_id = auth.uid()),
    'messages', (select coalesce(jsonb_agg(to_jsonb(n)), '[]') from public.notifications n where n.user_id = auth.uid()),
    'devices', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.push_tokens t where t.user_id = auth.uid()),
    'ai_use', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.ai_calls a where a.user_id = auth.uid()),
    'days_active', (select coalesce(jsonb_agg(a.day), '[]') from public.activity_days a where a.user_id = auth.uid()),
    'family', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.family_controls f
               where f.child_id = auth.uid() or private.is_guardian_of(f.child_id)),
    'employment', (select to_jsonb(e) from public.employees e where e.profile_id = auth.uid()));
$$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['checkin_reports', 'blocks', 'files', 'passes', 'campaign_views', 'deal_applications', 'payments',
                           'payout_accounts', 'subscriptions', 'push_tokens',
                           'ai_calls', 'activity_days'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select on public.files, public.passes, public.deal_applications, public.payments,
  public.payout_accounts, public.subscriptions, public.push_tokens, public.ai_calls to authenticated;
create policy files_own on public.files for select to authenticated using (owner_id = (select auth.uid()));
create policy passes_own on public.passes for select to authenticated using (user_id = (select auth.uid()));
create policy applications_own on public.deal_applications for select to authenticated
  using (creator_id = (select auth.uid()));
create policy payments_own on public.payments for select to authenticated
  using ((select auth.uid()) in (payer_id, payee_id) or (select private.has_role('SUPPORT_AGENT', 'HR_FINANCE_MANAGER')));
create policy payouts_own on public.payout_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy subscriptions_own on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_own on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));
create policy ai_calls_own on public.ai_calls for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

-- Functions start closed, then each is opened to exactly who needs it.
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as signature, p.proname as name from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
             'media_kit', 'live_offers', 'live_checkins', 'report_checkin', 'record_offer_views', 'claim_pass', 'redeem_pass', 'open_deals',
             'apply_to_deal', 'partner_applicants', 'answer_application', 'deliver_deal', 'start_payment',
             'bill_share', 'start_bill_payment', 'claim_deliveries', 'finish_delivery', 'save_push_token',
             'drop_push_token', 'settle_payment', 'renew_subscription', 'end_subscription', 'refund_payment',
             'partner_report', 'executive_days', 'executive_now', 'mark_active', 'find_people',
             'support_staff', 'my_team', 'raise_alerts', 'export_my_data', 'purge_expired_checkins', 'unused_files']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if f.name <> all (array['start_bill_payment', 'claim_deliveries', 'finish_delivery', 'settle_payment',
                            'renew_subscription', 'end_subscription', 'refund_payment', 'raise_alerts',
                            'purge_expired_checkins', 'unused_files']) then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end $$;
-- Two pages open without signing in: a media kit and a friend's share of a bill.
grant execute on function public.media_kit(text), public.bill_share(uuid) to anon;

-- -----------------------------------------------------------------------------
-- Settings
-- -----------------------------------------------------------------------------
update public.system_configs set value = value || '{"trip_pass_days": 14, "phone_checkout": false}'
 where key = 'pricing.b2c';
update public.system_configs
   set value = '{"spot_camera": true, "vibe_map": true, "split_wallet": true, "wardrobe": true, "creator_deals": true}'
 where key = 'features.flags';
-- The provider in use now decides the model, so these two would only mislead.
delete from public.system_configs where key in ('ai.default_model', 'ai.fallback_model');

insert into public.system_configs (key, value, description, is_public) values
  ('ai.minimum_age', '18', 'Youngest age for AI features. Check your AI provider''s terms before lowering it', false),
  ('payments.platform_fee_percent', '10', 'RoamCut''s share of paid passes and brand deals, from 0 to 50', false),
  ('alerts.ai_daily_usd', '20', 'Opens an incident when AI spend passes this in one day', false),
  ('map.style', '{"tiles": "https://tiles.openfreemap.org/planet", "glyphs": "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", "credit": "OpenFreeMap © OpenMapTiles, data from OpenStreetMap"}',
     'Where the phone map gets its tiles', true),
  ('auth.providers', '[]', 'Extra sign-in buttons: "google" and "apple". Turn them on in Supabase first', true),
  ('payroll.rules', '{"timezone": "Europe/London", "overtime_multiplier": 1.5, "weekly_hours": 37.5, "paid_kinds": ["REGULAR", "PTO"], "uk": {"tax_year": "2026-27", "allowance_minor": 1257000, "bands": [[3770000, 20], [11257000, 40], [null, 45]], "ni_monthly": [104800, 418900], "ni_percent": [8, 2]}}',
     'How draft pay is worked out. Check the UK figures every April', false),
  ('notifications.templates', '{
    "incident_update": {"title": "Update: {title}", "body": "{message}", "off": false, "channels": ["in_app", "push", "email"]},
    "incident_resolved": {"title": "Resolved: {title}", "body": "{message}", "off": false, "channels": ["in_app", "push", "email"], "confirm": true},
    "incident_late": {"title": "Out of time: {title}", "body": "This incident has passed its deadline.", "off": false, "channels": ["in_app", "push"]},
    "payslip_issued": {"title": "Your {period} payslip is ready", "body": "Open My work in the console to read it, then confirm here.", "off": false, "channels": ["in_app", "push", "email"], "confirm": true},
    "partner_verified": {"title": "{business} is approved", "body": "Sign in to the console to claim your venue and add an offer.", "off": false, "channels": ["in_app", "email"]},
    "partner_rejected": {"title": "We could not approve {business}", "body": "Reply through Report a problem and we will explain.", "off": false, "channels": ["in_app", "email"]},
    "deal_applied": {"title": "New application: {deal}", "body": "A creator applied. Answer them in the console.", "off": false, "channels": ["in_app", "email"]},
    "deal_accepted": {"title": "You got it: {deal}", "body": "The brand accepted you. Send your link when it is live.", "off": false, "channels": ["in_app", "push", "email"], "confirm": true},
    "deal_declined": {"title": "{deal} went to someone else", "body": "Thanks for applying. New deals arrive often.", "off": false, "channels": ["in_app"]},
    "deal_delivered": {"title": "Ready to review: {deal}", "body": "The creator sent their link. Check it, then pay them.", "off": false, "channels": ["in_app", "email"]},
    "payment_received": {"title": "{amount} is on its way", "body": "For {item}. It reaches your bank on your payout schedule.", "off": false, "channels": ["in_app", "push"]},
    "payment_made": {"title": "You paid {amount}", "body": "For {item}.", "off": false, "channels": ["in_app"]}
  }', 'Every message RoamCut sends. Words in {brackets} are filled in', false);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.passes;
  end if;
end $$;

reset check_function_bodies;
