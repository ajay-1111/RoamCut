-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Nobody uses RoamCut before agreeing to the terms. Each agreement is kept with its
-- version and time, so we can always show what somebody agreed to and when.
-- =============================================================================
create table public.agreements (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  -- The date the terms were last changed.
  version   text not null check (version ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'),
  agreed_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.profiles add column terms_version text;
drop trigger profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'tier_expires_at', 'plan_started_at', 'created_at', 'birth_date', 'guardian_id', 'terms_version');

-- Records that somebody agreed. Agreeing twice changes nothing.
create function private.agree(person uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.agreements (user_id, version) values (person, wanted) on conflict do nothing;
  update public.profiles set terms_version = greatest(terms_version, wanted) where id = person;
end $$;

create function public.agree_to_terms(version text) returns void
language sql security definer set search_path = '' as $$
  select private.agree(auth.uid(), version);
$$;

-- People who agreed while signing up are not asked again.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name',
                                new.raw_user_meta_data ->> 'full_name'), 80));
  if new.raw_user_meta_data ->> 'terms_version' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
    perform private.agree(new.id, new.raw_user_meta_data ->> 'terms_version');
  end if;
  return new;
end $$;

create or replace function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_most_data() || jsonb_build_object(
    'linked_channels', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.linked_channels c where c.user_id = auth.uid()),
    'films', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.films f where f.owner_id = auth.uid()),
    'film_uses', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from public.film_uses u where u.owner_id = auth.uid()),
    'film_extras', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from public.film_extras e where e.owner_id = auth.uid()),
    'directions', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.directions d where d.owner_id = auth.uid()),
    'agreements', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from public.agreements a where a.user_id = auth.uid()));
$$;

alter table public.agreements enable row level security;
revoke all on public.agreements from anon, authenticated;
grant all on public.agreements to service_role;
grant select on public.agreements to authenticated;
create policy agreements_own on public.agreements for select to authenticated using (user_id = (select auth.uid()));
revoke all on function public.agree_to_terms(text) from public, anon;
grant execute on function public.agree_to_terms(text) to authenticated;
