-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- RoamCut: age rules, family accounts, anonymous check-ins, AI quotas and the
-- provider selection that the Connections screen edits.
--
--   Under 16   needs a linked parent or guardian (18 or over)
--   16 and 17  own account; content stays private; no live map posts
--   18 plus    everything
-- Ages are self-declared. Choose an age-check provider before public launch.
-- =============================================================================

alter table public.profiles
  add column birth_date  date check (birth_date > date '1900-01-01'),
  add column guardian_id uuid references public.profiles (id) on delete set null,
  add constraint profiles_not_own_guardian check (guardian_id is distinct from id);
create index profiles_guardian_idx on public.profiles (guardian_id);

-- Users may not edit these directly; the functions below set them once.
drop trigger profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'created_at', 'birth_date', 'guardian_id');

-- True when the caller has declared an age of at least `years`.
create function private.age_at_least(years integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.birth_date <= current_date - make_interval(years => years)
                   from public.profiles p where p.id = auth.uid()), false);
$$;

-- True when the caller may use the app: 16 or over, or linked to a guardian.
create function private.account_ready() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.age_at_least(16) or exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.birth_date is not null and p.guardian_id is not null);
$$;

-- True when the caller is the guardian of this child.
create function private.is_guardian_of(child uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = child and p.guardian_id = auth.uid());
$$;

-- What a guardian has allowed. Everything that shares or locates starts off.
create table public.family_controls (
  child_id        uuid primary key references public.profiles (id) on delete cascade,
  camera_location boolean not null default false,
  save_clips      boolean not null default true,
  trip_outfits    boolean not null default true,
  updated_at      timestamptz not null default now()
);
create trigger family_controls_touch before update on public.family_controls
  for each row execute function private.touch_updated_at();
create trigger family_controls_guard before update on public.family_controls
  for each row execute function private.guard_columns('child_id');

-- One-time codes a guardian reads out to their child. Only a hash is stored.
create table public.family_codes (
  code_hash   bytea primary key,
  guardian_id uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '15 minutes',
  used_at     timestamptz
);
create index family_codes_guardian_idx on public.family_codes (guardian_id);

-- Records the caller's birth date once, and says what they must do next.
create function public.set_birth_date(born date) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if born is null or born > current_date or born < current_date - interval '120 years' then
    raise exception 'Enter a real date of birth' using errcode = '22023';
  end if;
  update public.profiles set birth_date = born where id = auth.uid() and birth_date is null;
  if not found then
    raise exception 'Date of birth is already set; contact support to correct it' using errcode = '42501';
  end if;
  return case when private.account_ready() then 'READY' else 'NEEDS_GUARDIAN' end;
end $$;

-- Gives an adult a code to link one child account. Replaces any unused code.
create function public.create_family_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  noise bytea := extensions.gen_random_bytes(10);
  code text := '';
begin
  if not private.age_at_least(18) then
    raise exception 'Only an adult can add a child' using errcode = '42501';
  end if;
  for i in 0..9 loop
    code := code || substr(letters, get_byte(noise, i) % 32 + 1, 1);
  end loop;
  delete from public.family_codes where guardian_id = auth.uid() and used_at is null;
  insert into public.family_codes (code_hash, guardian_id)
  values (extensions.digest(code, 'sha256'), auth.uid());
  return code;
end $$;

-- Links the calling child to the guardian who created the code.
create function public.join_family(code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  guardian uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid()
                 and birth_date is not null and guardian_id is null) or private.age_at_least(16) then
    raise exception 'This account does not need a guardian' using errcode = '42501';
  end if;
  update public.family_codes c set used_at = now()
   where c.code_hash = extensions.digest(upper(trim(code)), 'sha256')
     and c.used_at is null and c.expires_at > now()
  returning c.guardian_id into guardian;
  if guardian is null then
    raise exception 'That code is wrong or has expired' using errcode = '22023';
  end if;
  update public.profiles set guardian_id = guardian where id = auth.uid();
  insert into public.family_controls (child_id) values (auth.uid());
end $$;

-- True when the caller may send a location to the camera service.
create function public.can_use_location() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.age_at_least(16) or (private.account_ready() and exists (
    select 1 from public.family_controls where child_id = auth.uid() and camera_location));
$$;

-- -----------------------------------------------------------------------------
-- Check-ins: adults only, anonymous by default, delayed by default
-- -----------------------------------------------------------------------------
alter table public.vibe_checkins
  add column share_now  boolean not null default false,
  add column show_name  boolean not null default false,
  add column visible_at timestamptz not null default now();

-- The server sets every time, so a client cannot backdate or extend a check-in.
create or replace function private.stamp_checkin() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.visible_at := now() + case when new.share_now then interval '0' else interval '30 minutes' end;
  new.expires_at := now() + interval '12 hours';
  return new;
end $$;

-- People read only their own rows here. Everyone else's come from live_checkins().
drop policy checkins_select on public.vibe_checkins;
create policy checkins_select on public.vibe_checkins for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

-- The live map: no user ids, and a name only when the author chose to show it.
create function public.live_checkins(only_spot uuid default null)
returns table (id uuid, spot_id uuid, video_key text, duration_seconds numeric, display_name text, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.spot_id, c.video_key, c.duration_seconds,
         case when c.show_name then p.display_name end, c.user_id = auth.uid()
  from public.vibe_checkins c join public.profiles p on p.id = c.user_id
  where private.account_ready() and c.visible_at <= now() and c.expires_at > now()
    and (only_spot is null or c.spot_id = only_spot)
  order by c.visible_at desc limit 200;
$$;

-- -----------------------------------------------------------------------------
-- Age rules on existing tables. Restrictive policies narrow the ones in 001.
-- -----------------------------------------------------------------------------
create policy checkins_adults on public.vibe_checkins as restrictive for insert to authenticated
  with check ((select private.age_at_least(18)));
create policy content_age_insert on public.content_items as restrictive for insert to authenticated
  with check ((select private.account_ready())
              and (visibility = 'PRIVATE' or (select private.age_at_least(18))));
create policy content_age_update on public.content_items as restrictive for update to authenticated
  using (true)
  with check (visibility = 'PRIVATE' or (select private.age_at_least(18))
              or (select private.is_super_admin()));
create policy bills_age on public.split_bills as restrictive for insert to authenticated
  with check ((select private.age_at_least(16)));
create policy wardrobe_ready on public.wardrobe_items as restrictive for insert to authenticated
  with check ((select private.account_ready()));
create policy partners_adults on public.b2b_partners as restrictive for insert to authenticated
  with check ((select private.age_at_least(18)));

-- A guardian sees their child's profile, never the child's clips.
create policy profiles_guardian on public.profiles for select to authenticated
  using (guardian_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- AI quota: one counter per person per day
-- -----------------------------------------------------------------------------
create table public.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null default current_date,
  used    integer not null default 0,
  primary key (user_id, day)
);

-- Takes one AI request from today's allowance. Returns how many remain.
create function public.consume_ai_request() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  allowance integer;
  total integer;
begin
  if not private.account_ready() then
    raise exception 'Finish setting up your account first' using errcode = '42501';
  end if;
  select (c.value #>> '{}')::integer into allowance
    from public.system_configs c join public.profiles p on p.id = auth.uid()
   where c.key = case when p.tier = 'FREE' then 'ai.free_tier_daily_requests'
                      else 'ai.paid_daily_requests' end;
  insert into public.ai_usage as u (user_id, used) values (auth.uid(), 1)
  on conflict (user_id, day) do update set used = u.used + 1
    where u.used < coalesce(allowance, 0)
  returning used into total;
  if total is null or total > coalesce(allowance, 0) then
    raise exception 'Daily AI limit reached' using errcode = 'P0001';
  end if;
  return allowance - total;
end $$;

insert into public.system_configs (key, value, description, is_public) values
  ('ai.paid_daily_requests', '100', 'AI requests per Pro or Trip Pass user per day', true),
  ('providers.selection', '{}',
   'Overrides config/providers.toml: {"payments": {"active": "paypal", "enabled": true}}', false);

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
alter table public.family_controls enable row level security;
alter table public.family_codes enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.family_controls, public.family_codes, public.ai_usage from anon, authenticated;
grant all on public.family_controls, public.family_codes, public.ai_usage to service_role;

-- The child can always read the controls that apply to them.
grant select, update on public.family_controls to authenticated;
create policy family_controls_select on public.family_controls for select to authenticated
  using (child_id = (select auth.uid()) or private.is_guardian_of(child_id));
create policy family_controls_update on public.family_controls for update to authenticated
  using (private.is_guardian_of(child_id)) with check (private.is_guardian_of(child_id));
grant select on public.ai_usage to authenticated;
create policy ai_usage_own on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

revoke all on function
  public.set_birth_date(date), public.create_family_code(), public.join_family(text),
  public.can_use_location(), public.live_checkins(uuid), public.consume_ai_request()
from public, anon, authenticated;
grant execute on function
  public.set_birth_date(date), public.create_family_code(), public.join_family(text),
  public.can_use_location(), public.live_checkins(uuid), public.consume_ai_request()
to authenticated;
