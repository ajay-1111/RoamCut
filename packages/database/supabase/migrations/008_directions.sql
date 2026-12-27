-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Films planned from start to finish. People choose a type of film and a place, or
-- share their own pictures, and the server writes back a hook, script, pictures and
-- thumbnail that are ready to make.
-- =============================================================================

-- How many each plan includes a month.
update public.system_configs set value = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(value,
    '{plans,FREE,directions}', '3'), '{plans,TRIP_PASS,directions}', '10'), '{plans,STARTER,directions}', '10'),
    '{plans,CREATOR,directions}', '20'), '{plans,STUDIO,directions}', '30')
 where key = 'plans.matrix';

-- Who took a picture that we found, where its licence asks for a credit.
alter table public.files add column credit text not null default '' check (char_length(credit) <= 200);
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('clip', 'photo', 'film', 'voice', 'thumbnail', 'checkin', 'wardrobe'));

create table public.directions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  -- What was asked for, and the film that came back. The server checks both.
  brief      jsonb not null check (pg_column_size(brief) <= 20000),
  answer     jsonb check (pg_column_size(answer) <= 100000),
  status     public.film_status not null default 'QUEUED',
  problem    text check (char_length(problem) <= 200),
  attempts   integer not null default 0,
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index directions_owner_idx on public.directions (owner_id, created_at desc);
create index directions_waiting_idx on public.directions (created_at) where status in ('QUEUED', 'WORKING');
create trigger directions_touch before update on public.directions
  for each row execute function private.touch_updated_at();

create function private.directions_left(person uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(coalesce((private.plan(private.current_tier(person)) ->> 'directions')::integer, 0)
    - (select count(*)::integer from public.directions d
       where d.owner_id = person and d.status <> 'FAILED' and d.created_at >= private.allowance_since(person)), 0);
$$;

-- How many plans the caller has left this month.
create function public.directions_left() returns integer
language sql stable security definer set search_path = '' as $$
  select private.directions_left(auth.uid());
$$;

-- Server only: puts a film in the queue to be planned.
create function public.queue_direction(owner uuid, wanted jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  result uuid;
begin
  -- One at a time per person, so two taps cannot spend the same allowance.
  perform 1 from public.profiles where id = owner for update;
  if not found then raise exception 'No such person' using errcode = '42501'; end if;
  if exists (select 1 from public.directions d where d.owner_id = owner and d.status in ('QUEUED', 'WORKING')) then
    raise exception 'We are still writing your last film' using errcode = 'P0001';
  end if;
  if private.directions_left(owner) = 0 then
    raise exception 'You have used all the films we write for you this month. You can still make your own' using errcode = 'P0001';
  end if;
  insert into public.directions (owner_id, brief) values (owner, wanted) returning id into result;
  return result;
end $$;

-- Server only: hands out the next one. If a server stopped halfway, it is tried once more.
create function public.claim_direction() returns setof public.directions
language sql security definer set search_path = '' as $$
  update public.directions d set status = 'WORKING', started_at = now(), attempts = d.attempts + 1
  where d.id = (select w.id from public.directions w
                where w.status = 'QUEUED' or (w.status = 'WORKING' and w.attempts < 2 and w.started_at < now() - interval '15 minutes')
                order by w.created_at limit 1 for update skip locked)
  returning d.*;
$$;

-- Server only: saves the plan, or says why there is none.
create function public.finish_direction(direction uuid, answer jsonb, trouble text default null) returns void
language sql security definer set search_path = '' as $$
  update public.directions d set answer = finish_direction.answer, problem = left(trouble, 200),
    status = case when trouble is null then 'READY' else 'FAILED' end::public.film_status
  where d.id = direction and d.status = 'WORKING';
$$;

-- Server only: stored files that nothing uses any more, now that plans use them too.
create or replace function public.unused_files() returns setof text
language sql stable security definer set search_path = '' as $$
  with keep as (select make_interval(days => coalesce((private.setting('plans.matrix') ->> 'keep_days')::integer, 30)) as days)
  select f.key from public.files f, keep
  where (f.kind = 'checkin' and f.created_at < now() - interval '13 hours')
     or (f.kind in ('clip', 'photo') and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.content_items c where c.video_key = f.key)
         and not exists (select 1 from public.films m where m.owner_id = f.owner_id and m.updated_at > now() - keep.days
                         and m.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('key', f.key)))
         and not exists (select 1 from public.directions d where d.owner_id = f.owner_id and d.created_at > now() - keep.days
                         and d.answer #> '{design,scenes}' @> jsonb_build_array(jsonb_build_object('key', f.key))))
     or (f.kind = 'film' and (f.created_at < now() - keep.days
         or (f.created_at < now() - interval '1 day'
             and not exists (select 1 from public.films m where f.key in (m.film_key, m.preview_key)))))
     or (f.kind in ('voice', 'thumbnail') and f.created_at < now() - keep.days)
     or (f.kind = 'wardrobe' and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.wardrobe_items w where w.image_key = f.key))
  order by f.created_at limit 100;
$$;

create or replace function public.purge_expired_checkins() returns setof text
language sql security definer set search_path = '' as $$
  with gone as (delete from public.vibe_checkins where expires_at < now() returning video_key),
       old_views as (delete from public.campaign_views where day < current_date - 90),
       old_days as (delete from public.activity_days where day < current_date - 400),
       old_films as (delete from public.films where status in ('READY', 'FAILED')
         and updated_at < now() - make_interval(days => coalesce((private.setting('plans.matrix') ->> 'keep_days')::integer, 30))),
       old_uses as (delete from public.film_uses where created_at < now() - interval '400 days'),
       -- Longer than a month, so that clearing up never refills an allowance.
       old_directions as (delete from public.directions where created_at < now() - interval '40 days')
  select video_key from gone;
$$;

create or replace function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_most_data() || jsonb_build_object(
    'linked_channels', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.linked_channels c where c.user_id = auth.uid()),
    'films', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.films f where f.owner_id = auth.uid()),
    'film_uses', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from public.film_uses u where u.owner_id = auth.uid()),
    'film_extras', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from public.film_extras e where e.owner_id = auth.uid()),
    'directions', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.directions d where d.owner_id = auth.uid()));
$$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
alter table public.directions enable row level security;
revoke all on public.directions from anon, authenticated;
grant all on public.directions to service_role;
grant select on public.directions to authenticated;
create policy directions_own on public.directions for select to authenticated using (owner_id = (select auth.uid()));
revoke all on function public.directions_left(), public.queue_direction(uuid, jsonb), public.claim_direction(),
  public.finish_direction(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.directions_left() to authenticated, service_role;
grant execute on function public.queue_direction(uuid, jsonb), public.claim_direction(),
  public.finish_direction(uuid, jsonb, text) to service_role;
