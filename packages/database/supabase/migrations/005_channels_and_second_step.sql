-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Checked follower counts for more than one network, and two-step sign-in for
-- everyone who turns it on, wherever their password is used.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Linked channels
-- -----------------------------------------------------------------------------
create table public.linked_channels (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  network    text not null check (network in ('youtube', 'instagram')),
  channel_id text not null check (char_length(channel_id) <= 60),
  -- The name people type, needed to look some networks up again.
  handle     text not null check (char_length(handle) <= 60),
  title      text not null check (char_length(title) <= 200),
  followers  integer not null check (followers >= 0),
  checked_at timestamptz not null default now(),
  primary key (user_id, network),
  -- One channel cannot vouch for two people.
  unique (network, channel_id)
);
alter table public.linked_channels enable row level security;
revoke all on public.linked_channels from anon, authenticated;
grant all on public.linked_channels to service_role;
grant select on public.linked_channels to authenticated;
create policy channels_own on public.linked_channels for select to authenticated
  using (user_id = (select auth.uid()));

-- The profile keeps a copy of each checked count, because deals are matched on it.
drop trigger profiles_checked_count on public.profiles;
drop function private.keep_checked_count();
create function private.keep_checked_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.followers := new.followers || coalesce(
    (select jsonb_object_agg(c.network, c.followers) from public.linked_channels c where c.user_id = new.id), '{}');
  return new;
end $$;
create trigger profiles_checked_counts before update on public.profiles
  for each row execute function private.keep_checked_counts();

create function private.copy_checked_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set followers = followers - old.network where tg_op = 'DELETE' and id = old.user_id;
  -- The trigger on profiles adds the new number.
  update public.profiles set updated_at = now() where tg_op <> 'DELETE' and id = new.user_id;
  return null;
end $$;
create trigger linked_channels_copy after insert or update or delete on public.linked_channels
  for each row execute function private.copy_checked_count();

insert into public.linked_channels (user_id, network, channel_id, handle, title, followers, checked_at)
select id, 'youtube', youtube_id, left(youtube_name, 60), youtube_name, coalesce((followers ->> 'youtube')::integer, 0), youtube_at
from public.profiles where youtube_id is not null;

drop trigger profiles_guard on public.profiles;
alter table public.profiles drop column youtube_id, drop column youtube_name, drop column youtube_at;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'tier_expires_at', 'created_at', 'birth_date', 'guardian_id');

create function private.checked_networks(person uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(network order by network), '{}') from public.linked_channels where user_id = person;
$$;

create or replace function public.media_kit(kit_handle text)
returns table (display_name text, handle text, bio text, persona public.vibe_persona,
               followers jsonb, public_clips bigint, deals_done bigint, checked text[])
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.handle, p.bio, p.persona, p.followers,
         (select count(*) from public.content_items c
          where c.author_id = p.id and c.visibility = 'PUBLIC'),
         (select count(*) from public.deal_applications d
          where d.creator_id = p.id and d.status in ('DELIVERED', 'PAID')),
         private.checked_networks(p.id)
  from public.profiles p
  where p.handle = lower(kit_handle) and p.media_kit_public
    and p.birth_date <= current_date - interval '18 years';
$$;

-- Businesses see which numbers are checked before they answer a creator.
drop function public.partner_applicants(uuid);
create function public.partner_applicants(partner uuid)
returns table (id uuid, campaign_id uuid, deal text, budget_minor bigint, currency character(3),
               creator text, handle text, bio text, followers jsonb, checked text[], pitch text,
               status public.application_status, delivery_url text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, c.id, c.title, c.budget_minor, c.currency, coalesce(p.display_name, 'Creator'),
         case when p.media_kit_public then p.handle end,
         case when p.media_kit_public then p.bio end,
         case when p.media_kit_public then p.followers else '{}'::jsonb end,
         case when p.media_kit_public then private.checked_networks(p.id) else '{}' end,
         a.pitch, a.status, a.delivery_url, a.created_at
  from public.deal_applications a
  join public.b2b_campaigns c on c.id = a.campaign_id
  join public.profiles p on p.id = a.creator_id
  where c.partner_id = partner and private.owns_partner(partner)
  order by a.created_at desc limit 200;
$$;

-- Hands out channels whose count is a day old. Marking them first means two servers
-- never check the same one.
drop function public.claim_channels(integer);
create function public.claim_channels(kind text, batch integer)
returns table (user_id uuid, channel_id text, handle text)
language sql security definer set search_path = '' as $$
  update public.linked_channels l set checked_at = now()
  where (l.user_id, l.network) in (
    select d.user_id, d.network from public.linked_channels d
    where d.network = kind and d.checked_at < now() - interval '1 day'
    order by d.checked_at limit least(batch, 50) for update skip locked)
  returning l.user_id, l.channel_id, l.handle;
$$;

-- Linked channels belong in a data request too.
alter function public.export_my_data() rename to export_most_data;
alter function public.export_most_data() set schema private;
create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_most_data() || jsonb_build_object('linked_channels',
    (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.linked_channels c where c.user_id = auth.uid()));
$$;

-- -----------------------------------------------------------------------------
-- Two-step sign-in
-- -----------------------------------------------------------------------------
-- Runs before every request to the database. A stolen password alone then reads and
-- changes nothing, even if someone skips our apps and calls the database directly.
create function public.check_second_step() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified') then
    raise exception 'Enter the code from your authenticator app first' using errcode = '42501';
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.check_second_step';
    notify pgrst, 'reload config';
  end if;
end $$;

revoke all on function public.partner_applicants(uuid), public.claim_channels(text, integer),
  public.export_my_data(), public.check_second_step() from public, anon, authenticated;
grant execute on function public.partner_applicants(uuid), public.export_my_data() to authenticated, service_role;
grant execute on function public.claim_channels(text, integer) to service_role;
grant execute on function public.check_second_step() to anon, authenticated, service_role;
