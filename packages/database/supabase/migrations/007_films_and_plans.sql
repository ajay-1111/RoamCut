-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Films made from several clips and photos with voices, and the plans that pay for
-- them. Every price and limit lives in one setting, so changing one needs no release.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Prices and limits
-- -----------------------------------------------------------------------------
delete from public.system_configs where key = 'pricing.b2c';
insert into public.system_configs (key, value, description, is_public) values
  ('plans.matrix', '{
    "currency": "GBP",
    "phone_checkout": false,
    "preview_seconds": 10,
    "retakes": 3,
    "keep_days": 30,
    "extra_days": 365,
    "plans": {
      "FREE":      {"monthly_minor": 0,   "yearly_minor": 0,    "reels": 3,  "reel_seconds": 15, "vlogs": 0, "vlog_seconds": 0,   "previews": 10, "height": 720},
      "TRIP_PASS": {"price_minor": 299,   "days": 14,           "reels": 5,  "reel_seconds": 60, "vlogs": 1, "vlog_seconds": 180, "previews": 30, "height": 1080},
      "STARTER":   {"monthly_minor": 199, "yearly_minor": 1990, "reels": 5,  "reel_seconds": 30, "vlogs": 0, "vlog_seconds": 0,   "previews": 20, "height": 1080},
      "CREATOR":   {"monthly_minor": 499, "yearly_minor": 4990, "reels": 10, "reel_seconds": 60, "vlogs": 1, "vlog_seconds": 240, "previews": 40, "height": 1080},
      "STUDIO":    {"monthly_minor": 899, "yearly_minor": 8990, "reels": 15, "reel_seconds": 60, "vlogs": 2, "vlog_seconds": 420, "previews": 60, "height": 1080}
    },
    "extras": {
      "REELS_5": {"name": "5 more reels", "format": "REEL", "count": 5, "seconds": 60,  "price_minor": 149},
      "VLOG_1":  {"name": "1 more vlog",  "format": "VLOG", "count": 1, "seconds": 420, "price_minor": 99},
      "VLOG_3":  {"name": "3 more vlogs", "format": "VLOG", "count": 3, "seconds": 420, "price_minor": 249}
    }
  }', 'What each plan costs and allows, and the extras members can add', true);
update public.system_configs set value = value || '{
    "film_ready": {"title": "Your film is ready", "body": "{title} is in your studio for {days} days. Save it to your phone.", "off": false, "channels": ["in_app", "push"]},
    "film_failed": {"title": "Your film could not be made", "body": "{title}: {problem} It did not use up your plan.", "off": false, "channels": ["in_app", "push"]}
  }' where key = 'notifications.templates';

alter table public.profiles add column plan_started_at timestamptz;
drop trigger profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'tier_expires_at', 'plan_started_at', 'created_at', 'birth_date', 'guardian_id');

-- What was bought, such as CREATOR:YEARLY or VLOG_1.
alter table public.payments
  add column item text check (char_length(item) <= 40),
  -- The full price of a plan. The first payment is lower when an old plan is being replaced.
  add column renews_minor bigint;
alter table public.subscriptions
  add column tier public.subscription_tier not null default 'STUDIO',
  add column yearly boolean not null default false,
  add column price_minor bigint not null default 0,
  add column paid_at timestamptz not null default now();
alter table public.subscriptions alter column tier drop default;

-- Subscriptions replaced by an upgrade, waiting for the server to stop them.
create table public.ended_subscriptions (
  subscription_id text primary key,
  provider        text not null,
  created_at      timestamptz not null default now()
);

create function private.plan(tier public.subscription_tier) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.setting('plans.matrix') -> 'plans' -> tier::text;
$$;

-- -----------------------------------------------------------------------------
-- Films
-- -----------------------------------------------------------------------------
create type public.film_format as enum ('REEL', 'VLOG');
create type public.film_status as enum ('QUEUED', 'WORKING', 'READY', 'FAILED');
create type public.film_paid_by as enum ('PREVIEW', 'PLAN', 'EXTRA');

create table public.films (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  format       public.film_format not null,
  -- Scenes, voices and music. The server checks it before saving and again before use.
  design       jsonb not null check (pg_column_size(design) <= 100000),
  status       public.film_status not null default 'QUEUED',
  -- True while the job is only the free opening seconds.
  preview      boolean not null,
  preview_key  text,
  film_key     text,
  seconds      numeric(6, 2),
  height       integer not null default 1080,
  -- What this film has been paid for: its longest length, and how often it was made.
  paid_seconds integer not null default 0,
  retakes      integer not null default 0,
  problem      text check (char_length(problem) <= 200),
  attempts     integer not null default 0,
  started_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index films_owner_idx on public.films (owner_id, created_at desc);
create index films_waiting_idx on public.films (updated_at) where status in ('QUEUED', 'WORKING');
create trigger films_touch before update on public.films
  for each row execute function private.touch_updated_at();

-- Extra films somebody bought.
create table public.film_extras (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  payment_id uuid unique references public.payments (id) on delete set null,
  format     public.film_format not null,
  seconds    integer not null check (seconds > 0),
  total      integer not null check (total > 0),
  used       integer not null default 0 check (used between 0 and total),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index film_extras_owner_idx on public.film_extras (owner_id);

-- One row each time a preview or a film uses up some allowance.
create table public.film_uses (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  -- Kept when the film goes, so deleting a film never gives its allowance back.
  film_id    uuid references public.films (id) on delete set null,
  format     public.film_format not null,
  paid_by    public.film_paid_by not null,
  extra_id   uuid references public.film_extras (id) on delete set null,
  returned   boolean not null default false,
  created_at timestamptz not null default now()
);
create index film_uses_owner_idx on public.film_uses (owner_id, created_at);

-- Allowances refill on the day of the month the plan started, for yearly plans too.
create function private.allowance_since(person uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select s.start + make_interval(months => (extract(year from age(now(), s.start)) * 12
                                            + extract(month from age(now(), s.start)))::integer)
  from (select case when private.current_tier(p.id) = 'FREE' then p.created_at
                    else coalesce(p.plan_started_at, p.created_at) end as start
        from public.profiles p where p.id = person) s;
$$;

create function private.films_used(person uuid, kind public.film_format, how public.film_paid_by) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.film_uses u
  where u.owner_id = person and u.paid_by = how and not u.returned
    and (how = 'PREVIEW' or u.format = kind) and u.created_at >= private.allowance_since(person);
$$;

-- What the caller can still make.
create function public.film_allowance()
returns table (tier public.subscription_tier, reels_left integer, reel_seconds integer, vlogs_left integer,
               vlog_seconds integer, previews_left integer, extra_reels integer, extra_vlogs integer,
               refills_on date, ends_on date)
language sql stable security definer set search_path = '' as $$
  with me as (select p.id, private.current_tier(p.id) as tier, p.tier_expires_at from public.profiles p where p.id = auth.uid()),
       plan as (select private.plan(me.tier) as x from me),
       spare as (select e.format, sum(e.total - e.used)::integer as n from public.film_extras e
                 where e.owner_id = auth.uid() and e.expires_at > now() group by 1)
  select me.tier,
    greatest((x ->> 'reels')::integer - private.films_used(me.id, 'REEL', 'PLAN'), 0), (x ->> 'reel_seconds')::integer,
    greatest((x ->> 'vlogs')::integer - private.films_used(me.id, 'VLOG', 'PLAN'), 0), (x ->> 'vlog_seconds')::integer,
    greatest((x ->> 'previews')::integer - private.films_used(me.id, 'REEL', 'PREVIEW'), 0),
    coalesce((select n from spare where format = 'REEL'), 0), coalesce((select n from spare where format = 'VLOG'), 0),
    (private.allowance_since(me.id) + interval '1 month')::date,
    case when me.tier <> 'FREE' then me.tier_expires_at::date end
  from me, plan;
$$;

-- Server only: puts a film in the queue and takes it off the owner's allowance. The
-- server has already checked the design and measured its length.
create function public.queue_film(owner uuid, film uuid, film_title text, kind public.film_format,
                                  film_design jsonb, film_seconds numeric, only_preview boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  matrix jsonb := private.setting('plans.matrix');
  tier public.subscription_tier;
  plan jsonb;
  old public.films;
  extra public.film_extras;
  how public.film_paid_by;
  longest integer;
  plan_longest integer;
  allowed integer;
  result uuid := film;
begin
  -- One at a time per person, so two taps cannot spend the same allowance.
  perform 1 from public.profiles where id = owner for update;
  if not found then raise exception 'No such person' using errcode = '42501'; end if;
  tier := private.current_tier(owner);
  plan := private.plan(tier);
  if film is not null then
    select * into old from public.films f where f.id = film and f.owner_id = owner for update;
    if old.id is null then raise exception 'We could not find that film' using errcode = '42501'; end if;
    if old.status in ('QUEUED', 'WORKING') then
      raise exception 'That film is still being made' using errcode = 'P0001';
    end if;
  end if;
  if (select count(*) from public.films f where f.owner_id = owner and f.status in ('QUEUED', 'WORKING')) >= 2 then
    raise exception 'Two films are being made already. Wait for one to finish' using errcode = 'P0001';
  end if;

  if only_preview then
    if private.films_used(owner, kind, 'PREVIEW') >= (plan ->> 'previews')::integer then
      raise exception 'You have used this month''s previews' using errcode = 'P0001';
    end if;
    how := 'PREVIEW';
  elsif old.paid_seconds > 0 and old.format = kind and film_seconds <= old.paid_seconds
        and old.retakes < (matrix ->> 'retakes')::integer then
    how := null;  -- A change to a film that is already paid for.
  else
    allowed := (plan ->> case kind when 'REEL' then 'reels' else 'vlogs' end)::integer;
    plan_longest := (plan ->> case kind when 'REEL' then 'reel_seconds' else 'vlog_seconds' end)::integer;
    if film_seconds <= plan_longest and private.films_used(owner, kind, 'PLAN') < allowed then
      how := 'PLAN';
      longest := plan_longest;
    else
      select * into extra from public.film_extras e
       where e.owner_id = owner and e.format = kind and e.used < e.total and e.expires_at > now()
         and e.seconds >= film_seconds
       order by e.expires_at limit 1 for update;
      if extra.id is null then
        if allowed = 0 then
          raise exception 'Vlogs are not part of your plan' using errcode = 'P0001';
        elsif film_seconds > plan_longest then
          raise exception 'Your plan allows up to % seconds. This film is %', plan_longest, ceil(film_seconds) using errcode = 'P0001';
        end if;
        raise exception 'You have made all the % in your plan this month', case kind when 'REEL' then 'reels' else 'vlogs' end using errcode = 'P0001';
      end if;
      update public.film_extras set used = used + 1 where id = extra.id;
      how := 'EXTRA';
      longest := extra.seconds;
    end if;
  end if;

  if film is null then
    insert into public.films (owner_id, title, format, design, preview, height, paid_seconds, retakes)
    values (owner, film_title, kind, film_design, only_preview, (plan ->> 'height')::integer, coalesce(longest, 0),
            case when only_preview then 0 else 1 end)
    returning id into result;
  else
    update public.films f set title = film_title, format = kind, design = film_design, status = 'QUEUED',
           preview = only_preview, problem = null, attempts = 0, started_at = null, height = (plan ->> 'height')::integer,
           paid_seconds = coalesce(longest, case when f.format = kind then f.paid_seconds else 0 end),
           retakes = case when only_preview then f.retakes when how is null then f.retakes + 1 else 1 end
     where f.id = film;
  end if;
  if how is not null then
    insert into public.film_uses (owner_id, film_id, format, paid_by, extra_id) values (owner, result, kind, how, extra.id);
  end if;
  return result;
end $$;

-- Server only: hands out the next film. Previews are quick, so they go first. A film
-- whose server stopped halfway is tried once more.
create function public.claim_film() returns setof public.films
language sql security definer set search_path = '' as $$
  update public.films f set status = 'WORKING', started_at = now(), attempts = f.attempts + 1
  where f.id = (select w.id from public.films w
                where w.status = 'QUEUED' or (w.status = 'WORKING' and w.attempts < 2 and w.started_at < now() - interval '40 minutes')
                order by w.preview desc, w.updated_at limit 1 for update skip locked)
  returning f.*;
$$;

-- Server only: records how it went and tells the owner. A failure gives the allowance back.
create function public.finish_film(film uuid, made_key text, made_seconds numeric, trouble text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  done public.films;
  taken public.film_uses;
begin
  update public.films f set
    status = case when trouble is null then 'READY' else 'FAILED' end::public.film_status,
    problem = left(trouble, 200),
    preview_key = case when trouble is null and f.preview then made_key else f.preview_key end,
    film_key = case when trouble is null and not f.preview then made_key else f.film_key end,
    seconds = case when trouble is null then made_seconds else f.seconds end
  where f.id = film and f.status = 'WORKING' returning * into done;
  if done.id is null then return; end if;
  if trouble is not null then
    if done.preview or done.retakes = 1 then
      update public.film_uses u set returned = true
       where u.id = (select max(x.id) from public.film_uses x where x.film_id = film and not x.returned
                       and (x.paid_by = 'PREVIEW') = done.preview) returning * into taken;
      update public.film_extras set used = used - 1 where id = taken.extra_id and used > 0;
    end if;
    if not done.preview then
      update public.films f set retakes = greatest(f.retakes - 1, 0),
        paid_seconds = case when f.retakes <= 1 then 0 else f.paid_seconds end where f.id = film;
    end if;
    perform private.notify(done.owner_id, 'film_failed', jsonb_build_object('title', done.title, 'problem', trouble));
  elsif not done.preview then
    perform private.notify(done.owner_id, 'film_ready', jsonb_build_object('title', done.title,
      'days', private.setting('plans.matrix') ->> 'keep_days'));
  end if;
end $$;

-- Server only: stored files that nothing uses any more. Films and the clips inside them
-- stay for as long as the plans setting says.
create or replace function public.unused_files() returns setof text
language sql stable security definer set search_path = '' as $$
  with keep as (select make_interval(days => coalesce((private.setting('plans.matrix') ->> 'keep_days')::integer, 30)) as days)
  select f.key from public.files f, keep
  where (f.kind = 'checkin' and f.created_at < now() - interval '13 hours')
     or (f.kind in ('clip', 'photo') and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.content_items c where c.video_key = f.key)
         and not exists (select 1 from public.films m where m.owner_id = f.owner_id and m.updated_at > now() - keep.days
                         and m.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('key', f.key))))
     or (f.kind = 'film' and (f.created_at < now() - keep.days
         or (f.created_at < now() - interval '1 day'
             and not exists (select 1 from public.films m where f.key in (m.film_key, m.preview_key)))))
     or (f.kind = 'voice' and f.created_at < now() - keep.days)
     or (f.kind = 'wardrobe' and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.wardrobe_items w where w.image_key = f.key))
  order by f.created_at limit 100;
$$;
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('clip', 'photo', 'film', 'voice', 'checkin', 'wardrobe'));
create index films_keys_idx on public.films (film_key, preview_key);

-- A film whose file has gone is no use, so its record goes too.
create or replace function public.purge_expired_checkins() returns setof text
language sql security definer set search_path = '' as $$
  with gone as (delete from public.vibe_checkins where expires_at < now() returning video_key),
       old_views as (delete from public.campaign_views where day < current_date - 90),
       old_days as (delete from public.activity_days where day < current_date - 400),
       old_films as (delete from public.films where status in ('READY', 'FAILED')
         and updated_at < now() - make_interval(days => coalesce((private.setting('plans.matrix') ->> 'keep_days')::integer, 30))),
       old_uses as (delete from public.film_uses where created_at < now() - interval '400 days')
  select video_key from gone;
$$;

-- -----------------------------------------------------------------------------
-- Buying a plan or an extra
-- -----------------------------------------------------------------------------
-- What is left of a plan that is being replaced, in pence.
create function private.plan_credit(person uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select floor(s.price_minor * greatest(0, least(1,
      1 - extract(epoch from now() - s.paid_at) / extract(epoch from
        (s.paid_at + case when s.yearly then interval '1 year' else interval '1 month' end) - s.paid_at))))::bigint
    from public.subscriptions s where s.user_id = person and s.active), 0);
$$;

drop function public.start_payment(public.payment_purpose, uuid);
create function public.start_payment(what public.payment_purpose, subject uuid default null, chosen text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  matrix jsonb := private.setting('plans.matrix');
  now_on public.subscriptions;
  wanted jsonb;
  tier_name text := split_part(chosen, ':', 1);
  yearly boolean := split_part(chosen, ':', 2) = 'YEARLY';
  price bigint;
  offer public.b2b_campaigns;
  application public.deal_applications;
  pass public.passes;
  new_id uuid;
begin
  if not private.age_at_least(16) then
    raise exception 'Payments are off for under 16s' using errcode = '42501';
  end if;
  if what = 'PLAN' then
    wanted := matrix -> 'plans' -> tier_name;
    price := (wanted ->> case when yearly then 'yearly_minor' else 'monthly_minor' end)::bigint;
    if tier_name not in ('STARTER', 'CREATOR', 'STUDIO') or split_part(chosen, ':', 2) not in ('MONTHLY', 'YEARLY')
       or coalesce(price, 0) <= 0 then
      raise exception 'Choose a plan' using errcode = '22023';
    end if;
    select * into now_on from public.subscriptions where user_id = auth.uid() and active;
    if now_on.tier::text = tier_name and now_on.yearly = yearly then
      raise exception 'You already have this plan' using errcode = 'P0001';
    end if;
    if array_position(array['STARTER', 'CREATOR', 'STUDIO'], tier_name) < array_position(array['STARTER', 'CREATOR', 'STUDIO'], now_on.tier::text)
       or (now_on.tier::text = tier_name and now_on.yearly) then
      raise exception 'Stop your plan from renewing first, then choose a smaller one when it ends' using errcode = 'P0001';
    end if;
    if price - private.plan_credit(auth.uid()) < 50 then
      raise exception 'You have more than that left on your plan. Choose the yearly price' using errcode = 'P0001';
    end if;
    insert into public.payments (purpose, payer_id, subject_id, item, renews_minor, description, amount_minor, currency)
    values (what, auth.uid(), auth.uid(), chosen, price,
            'RoamCut ' || initcap(tier_name) || case when yearly then ', yearly' else ', monthly' end,
            price - private.plan_credit(auth.uid()), matrix ->> 'currency') returning id into new_id;
  elsif what = 'TRIP_PASS' then
    if private.current_tier(auth.uid()) not in ('FREE', 'TRIP_PASS') then
      raise exception 'Trip Pass is for people without a plan. Add an extra instead' using errcode = 'P0001';
    end if;
    insert into public.payments (purpose, payer_id, subject_id, description, amount_minor, currency)
    values (what, auth.uid(), auth.uid(), 'RoamCut Trip Pass',
            (matrix #>> '{plans,TRIP_PASS,price_minor}')::bigint, matrix ->> 'currency') returning id into new_id;
  elsif what = 'EXTRA' then
    wanted := matrix -> 'extras' -> chosen;
    if wanted is null then raise exception 'Choose an extra' using errcode = '22023'; end if;
    -- Extras are priced below plans, so they are for people who have one.
    if private.current_tier(auth.uid()) = 'FREE' then
      raise exception 'Extras are for people with a plan or a Trip Pass' using errcode = 'P0001';
    end if;
    insert into public.payments (purpose, payer_id, subject_id, item, description, amount_minor, currency)
    values (what, auth.uid(), auth.uid(), chosen, 'RoamCut, ' || (wanted ->> 'name'),
            (wanted ->> 'price_minor')::bigint, matrix ->> 'currency') returning id into new_id;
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


-- Server only: marks a payment paid and unlocks what it bought. Safe to call twice.
create or replace function public.settle_payment(payment uuid, subscription text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  paid public.payments;
  bought jsonb;
  yearly boolean;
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
    -- Someone on a plan keeps it. A second Trip Pass adds days and refills the films.
    update public.profiles set
      tier_expires_at = greatest(now(), case when tier = 'TRIP_PASS' then tier_expires_at end)
        + make_interval(days => coalesce((private.plan('TRIP_PASS') ->> 'days')::integer, 14)),
      tier = 'TRIP_PASS', plan_started_at = now()
    where id = paid.payer_id and private.current_tier(id) in ('FREE', 'TRIP_PASS');
  elsif paid.purpose = 'PLAN' then
    yearly := split_part(paid.item, ':', 2) = 'YEARLY';
    -- Three spare days cover a renewal that is slow to clear.
    update public.profiles set tier = split_part(paid.item, ':', 1)::public.subscription_tier, plan_started_at = now(),
      tier_expires_at = now() + case when yearly then interval '1 year 3 days' else interval '1 month 3 days' end
     where id = paid.payer_id;
    if subscription is not null and paid.payer_id is not null then
      insert into public.ended_subscriptions (subscription_id, provider)
      select s.subscription_id, s.provider from public.subscriptions s
       where s.user_id = paid.payer_id and s.active and s.subscription_id <> subscription
      on conflict do nothing;
      insert into public.subscriptions as s (user_id, provider, subscription_id, tier, yearly, price_minor)
      values (paid.payer_id, paid.provider, subscription, split_part(paid.item, ':', 1)::public.subscription_tier,
              yearly, coalesce(paid.renews_minor, paid.amount_minor))
      on conflict (user_id) do update set provider = excluded.provider, subscription_id = excluded.subscription_id,
        tier = excluded.tier, yearly = excluded.yearly, price_minor = excluded.price_minor,
        active = true, paid_at = now(), updated_at = now();
    end if;
  elsif paid.purpose = 'EXTRA' then
    bought := private.setting('plans.matrix') -> 'extras' -> paid.item;
    insert into public.film_extras (owner_id, payment_id, format, seconds, total, expires_at)
    values (paid.payer_id, paid.id, (bought ->> 'format')::public.film_format, (bought ->> 'seconds')::integer,
            (bought ->> 'count')::integer,
            now() + make_interval(days => coalesce((private.setting('plans.matrix') ->> 'extra_days')::integer, 365)));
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

-- Server only: a renewal arrived for a subscription.
create or replace function public.renew_subscription(subscription text, invoice text, amount bigint, code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner public.subscriptions;
begin
  select * into owner from public.subscriptions s where s.subscription_id = subscription;
  if owner.user_id is null then return; end if;
  insert into public.payments (purpose, payer_id, subject_id, item, description, amount_minor, renews_minor, currency, status, provider, provider_id, paid_at)
  values ('PLAN', owner.user_id, owner.user_id, owner.tier || case when owner.yearly then ':YEARLY' else ':MONTHLY' end,
          'RoamCut ' || initcap(owner.tier::text) || case when owner.yearly then ', yearly' else ', monthly' end,
          amount, amount, upper(code), 'PAID', owner.provider, invoice, now())
  on conflict (provider, provider_id) do nothing;
  if found then
    update public.profiles set tier = owner.tier,
      tier_expires_at = now() + case when owner.yearly then interval '1 year 3 days' else interval '1 month 3 days' end
     where id = owner.user_id;
    update public.subscriptions set paid_at = now(), updated_at = now() where user_id = owner.user_id;
  end if;
end $$;

-- Server only: money was returned, so take back what it unlocked.
create or replace function public.refund_payment(payment uuid) returns boolean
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
  elsif back.purpose in ('PLAN', 'TRIP_PASS') then
    update public.profiles set tier = 'FREE', tier_expires_at = null where id = back.payer_id;
  elsif back.purpose = 'EXTRA' then
    -- Films already made stay made. The rest of the extra goes.
    update public.film_extras set expires_at = now() where payment_id = back.id;
  elsif back.purpose = 'FAST_PASS' then
    update public.passes set status = 'CANCELLED' where id = back.subject_id and status = 'ACTIVE';
  elsif back.purpose = 'DEAL' then
    update public.deal_applications set status = 'DELIVERED' where id = back.subject_id;
  end if;
  return true;
end $$;

-- RoamCut's own income now includes extras.
create or replace function public.executive_days(first_day date, last_day date)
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
      where m.status = 'PAID' and m.purpose in ('PLAN', 'TRIP_PASS', 'EXTRA') and m.paid_at::date = d::date),
    (select coalesce(sum(m.fee_minor), 0)::bigint from public.payments m
      where m.status = 'PAID' and m.paid_at::date = d::date),
    (select count(*) from public.ai_calls i where i.created_at::date = d::date),
    (select coalesce(sum(i.cost_micros), 0)::bigint from public.ai_calls i where i.created_at::date = d::date),
    (select count(*) from public.incidents i where i.created_at::date = d::date)
  from generate_series(first_day, last_day, interval '1 day') d;
end $$;

-- Films, voices and limits belong in a data request too.
create or replace function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_most_data() || jsonb_build_object(
    'linked_channels', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.linked_channels c where c.user_id = auth.uid()),
    'films', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.films f where f.owner_id = auth.uid()),
    'film_uses', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from public.film_uses u where u.owner_id = auth.uid()),
    'film_extras', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from public.film_extras e where e.owner_id = auth.uid()));
$$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['films', 'film_extras', 'film_uses', 'ended_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select, delete on public.films to authenticated;
grant select on public.film_extras, public.film_uses to authenticated;
create policy films_own on public.films for select to authenticated using (owner_id = (select auth.uid()));
create policy films_remove on public.films for delete to authenticated
  using (owner_id = (select auth.uid()) and status in ('READY', 'FAILED'));
create policy film_extras_own on public.film_extras for select to authenticated using (owner_id = (select auth.uid()));
create policy film_uses_own on public.film_uses for select to authenticated using (owner_id = (select auth.uid()));

revoke all on function public.start_payment(public.payment_purpose, uuid, text), public.film_allowance(),
  public.queue_film(uuid, uuid, text, public.film_format, jsonb, numeric, boolean),
  public.claim_film(), public.finish_film(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.start_payment(public.payment_purpose, uuid, text), public.film_allowance() to authenticated, service_role;
grant execute on function public.queue_film(uuid, uuid, text, public.film_format, jsonb, numeric, boolean),
  public.claim_film(), public.finish_film(uuid, text, numeric, text) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.films;
  end if;
end $$;
