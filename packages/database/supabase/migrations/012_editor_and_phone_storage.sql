-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Two things. People change a planned film by saying what they want, as often as their
-- plan allows. And films live on their phone: once it has a copy, ours is deleted.
-- =============================================================================

-- -1 means no monthly limit. A daily limit still stops robots.
update public.system_configs set value = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(value,
    '{plans,FREE,edits}', '5'), '{plans,TRIP_PASS,edits}', '30'), '{plans,STARTER,edits}', '20'),
    '{plans,CREATOR,edits}', '100'), '{plans,STUDIO,edits}', '-1')
    || '{"edits_a_day": 40, "keep_days": 7}'
 where key = 'plans.matrix';

-- -----------------------------------------------------------------------------
-- Changing a planned film
-- -----------------------------------------------------------------------------
-- A change is a new plan that remembers which one it came from, so nothing is lost.
alter table public.directions
  add column edits_of uuid references public.directions (id) on delete set null,
  add column wish text not null default '' check (char_length(wish) <= 600);
alter table public.films add column direction_id uuid references public.directions (id) on delete set null;

-- What the director read and saw, so that a change is held to the same sources.
create table public.direction_research (
  direction_id uuid primary key references public.directions (id) on delete cascade,
  found        jsonb not null check (pg_column_size(found) <= 1000000)
);

create or replace function private.directions_left(person uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(coalesce((private.plan(private.current_tier(person)) ->> 'directions')::integer, 0)
    - (select count(*)::integer from public.directions d
       where d.owner_id = person and d.wish = '' and d.status <> 'FAILED'
         and d.created_at >= private.allowance_since(person)), 0);
$$;

create function private.edits_left(person uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when allowed < 0 then -1 else greatest(allowed
    - (select count(*)::integer from public.directions d
       where d.owner_id = person and d.wish <> '' and d.status <> 'FAILED'
         and d.created_at >= private.allowance_since(person)), 0) end
  from (select coalesce((private.plan(private.current_tier(person)) ->> 'edits')::integer, 0) as allowed) p;
$$;

-- How many changes the caller has left this month, or -1 where there is no limit.
create function public.edits_left() returns integer
language sql stable security definer set search_path = '' as $$
  select private.edits_left(auth.uid());
$$;

-- Server only: puts a change in the queue.
create function public.queue_edit(owner uuid, source uuid, wanted jsonb, wish text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  result uuid;
begin
  if coalesce(trim(wish), '') = '' then raise exception 'Say what to change' using errcode = '22023'; end if;
  perform 1 from public.profiles where id = owner for update;
  if not found then raise exception 'No such person' using errcode = '42501'; end if;
  if not exists (select 1 from public.directions d join public.direction_research r on r.direction_id = d.id
                 where d.id = source and d.owner_id = owner and d.status = 'READY') then
    raise exception 'We could not find that film' using errcode = '42501';
  end if;
  if exists (select 1 from public.directions d where d.owner_id = owner and d.status in ('QUEUED', 'WORKING')) then
    raise exception 'We are still writing your last film' using errcode = 'P0001';
  end if;
  if private.edits_left(owner) = 0 then
    raise exception 'You have used all the changes in your plan this month. You can still change it by hand' using errcode = 'P0001';
  end if;
  if (select count(*) from public.directions d where d.owner_id = owner and d.wish <> '' and d.created_at >= current_date)
     >= (private.setting('plans.matrix') ->> 'edits_a_day')::integer then
    raise exception 'That is a lot of changes for one day. Try again tomorrow' using errcode = 'P0001';
  end if;
  insert into public.directions (owner_id, brief, edits_of, wish) values (owner, wanted, source, trim(queue_edit.wish))
  returning id into result;
  return result;
end $$;

-- Server only: saves the plan with its research, or says why there is none.
drop function public.finish_direction(uuid, jsonb, text);
create function public.finish_direction(direction uuid, answer jsonb, trouble text default null, research jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.directions d set answer = finish_direction.answer, problem = left(trouble, 200),
    status = case when trouble is null then 'READY' else 'FAILED' end::public.film_status
  where d.id = direction and d.status = 'WORKING';
  if research is not null and trouble is null then
    insert into public.direction_research (direction_id, found) values (direction, research)
    on conflict (direction_id) do update set found = excluded.found;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Films that live on the phone
-- -----------------------------------------------------------------------------
-- Set once the finished film is on its owner's phone and this file has been deleted. The row
-- stays for a few days, so that we can say what happened to it.
alter table public.files add column on_phone_at timestamptz;

-- Server only: marks everything a film uses as kept on the phone, and lists it for deletion.
create function public.keep_on_phone(owner uuid, film uuid) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  kept public.films;
begin
  select * into kept from public.films f where f.id = film and f.owner_id = owner for update;
  if kept.id is null then raise exception 'We could not find that film' using errcode = '42501'; end if;
  if kept.status <> 'READY' or kept.preview then
    raise exception 'That film is not finished yet' using errcode = 'P0001';
  end if;
  return query
  with used as (
    select kept.film_key as key union select kept.preview_key
    union select s ->> 'key' from jsonb_array_elements(kept.design -> 'scenes') s
    union select e ->> 'key' from jsonb_array_elements(kept.design -> 'scenes') s, jsonb_array_elements(coalesce(s -> 'extras', '[]')) e)
  update public.files x set on_phone_at = now()
   where x.owner_id = owner and x.on_phone_at is null and x.key in (select u.key from used u)
     -- Not while another film is being made from it, or a saved clip needs it.
     and not exists (select 1 from public.content_items c where c.video_key = x.key)
     and not exists (select 1 from public.films o where o.owner_id = owner and o.status in ('QUEUED', 'WORKING')
                     and (o.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('key', x.key))
                       or o.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(jsonb_build_object('key', x.key))))))
  returning x.key;
end $$;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
alter table public.direction_research enable row level security;
revoke all on public.direction_research from anon, authenticated;
grant all on public.direction_research to service_role;
revoke all on function public.edits_left(), public.queue_edit(uuid, uuid, jsonb, text),
  public.finish_direction(uuid, jsonb, text, jsonb), public.keep_on_phone(uuid, uuid) from public, anon, authenticated;
grant execute on function public.edits_left() to authenticated, service_role;
grant execute on function public.queue_edit(uuid, uuid, jsonb, text), public.finish_direction(uuid, jsonb, text, jsonb),
  public.keep_on_phone(uuid, uuid) to service_role;
