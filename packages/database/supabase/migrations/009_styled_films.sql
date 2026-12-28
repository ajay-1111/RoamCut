-- RoamCut. Author: Ajay Reddy Gopu
-- =============================================================================
-- Styled films can show several photos in one scene, so clearing up must keep those too.
-- =============================================================================
create or replace function public.unused_files() returns setof text
language sql stable security definer set search_path = '' as $$
  with keep as (select make_interval(days => coalesce((private.setting('plans.matrix') ->> 'keep_days')::integer, 30)) as days)
  select f.key from public.files f, keep
  where (f.kind = 'checkin' and f.created_at < now() - interval '13 hours')
     or (f.kind in ('clip', 'photo') and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.content_items c where c.video_key = f.key)
         and not exists (select 1 from public.films m where m.owner_id = f.owner_id and m.updated_at > now() - keep.days
                         and (m.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('key', f.key))
                         or m.design -> 'scenes' @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(jsonb_build_object('key', f.key))))))
         and not exists (select 1 from public.directions d where d.owner_id = f.owner_id and d.created_at > now() - keep.days
                         and (d.answer #> '{design,scenes}' @> jsonb_build_array(jsonb_build_object('key', f.key))
                         or d.answer #> '{design,scenes}' @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(jsonb_build_object('key', f.key)))))))
     or (f.kind = 'film' and (f.created_at < now() - keep.days
         or (f.created_at < now() - interval '1 day'
             and not exists (select 1 from public.films m where f.key in (m.film_key, m.preview_key)))))
     or (f.kind in ('voice', 'thumbnail') and f.created_at < now() - keep.days)
     or (f.kind = 'wardrobe' and f.created_at < now() - interval '2 days'
         and not exists (select 1 from public.wardrobe_items w where w.image_key = f.key))
  order by f.created_at limit 100;
$$;
