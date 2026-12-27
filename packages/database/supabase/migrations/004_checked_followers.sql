-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Follower counts that RoamCut checks itself, so brands can trust them.
-- A creator proves a YouTube channel is theirs by putting their media kit link in
-- its description. The server then keeps the count up to date.
-- =============================================================================

alter table public.profiles
  add column youtube_id   text unique check (char_length(youtube_id) <= 60),
  add column youtube_name text check (char_length(youtube_name) <= 200),
  add column youtube_at   timestamptz;

-- Only the server links a channel.
drop trigger profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_columns(
    'id', 'role', 'tier', 'tier_expires_at', 'created_at', 'birth_date', 'guardian_id',
    'youtube_id', 'youtube_name', 'youtube_at');

-- Keeps a checked count as it was when its owner edits the numbers they type in.
create function private.keep_checked_count() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and old.youtube_id is not null then
    new.followers := (new.followers - 'youtube')
      || jsonb_strip_nulls(jsonb_build_object('youtube', old.followers -> 'youtube'));
  end if;
  return new;
end $$;
create trigger profiles_checked_count before update on public.profiles
  for each row execute function private.keep_checked_count();

-- The media kit now says which counts are checked.
drop function public.media_kit(text);
create function public.media_kit(kit_handle text)
returns table (display_name text, handle text, bio text, persona public.vibe_persona,
               followers jsonb, public_clips bigint, deals_done bigint, checked text[])
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.handle, p.bio, p.persona, p.followers,
         (select count(*) from public.content_items c
          where c.author_id = p.id and c.visibility = 'PUBLIC'),
         (select count(*) from public.deal_applications d
          where d.creator_id = p.id and d.status in ('DELIVERED', 'PAID')),
         case when p.youtube_id is not null then array['youtube'] else array[]::text[] end
  from public.profiles p
  where p.handle = lower(kit_handle) and p.media_kit_public
    and p.birth_date <= current_date - interval '18 years';
$$;

-- Hands out linked channels whose count is a day old. Marking them first means two
-- servers never check the same one.
create function public.claim_channels(batch integer) returns table (id uuid, youtube_id text)
language sql security definer set search_path = '' as $$
  update public.profiles p set youtube_at = now()
  where p.id in (select d.id from public.profiles d
                 where d.youtube_id is not null and d.youtube_at < now() - interval '1 day'
                 order by d.youtube_at limit least(batch, 50) for update skip locked)
  returning p.id, p.youtube_id;
$$;

revoke all on function public.media_kit(text), public.claim_channels(integer) from public, anon, authenticated;
grant execute on function public.media_kit(text) to anon, authenticated, service_role;
grant execute on function public.claim_channels(integer) to service_role;
