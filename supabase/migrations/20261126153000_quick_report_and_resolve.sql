begin;

-- Creates and completes a quick-fix ESO in one database transaction. If the
-- completion step fails, the newly-created report and its photos roll back too.
create function public.eso_create_resolved_v625(
  p_actor uuid,
  p_report uuid,
  p_data jsonb
) returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
  before_photos jsonb := coalesce(p_data->'beforePhotos','[]'::jsonb);
  after_photos jsonb := coalesce(p_data->'afterPhotos','[]'::jsonb);
  corrective_action text := trim(coalesce(p_data->>'correctiveAction',''));
  result jsonb;
begin
  if jsonb_typeof(before_photos) <> 'array' or jsonb_array_length(before_photos) not between 1 and 8 then
    raise exception 'Quick resolution requires 1 to 8 before photos';
  end if;
  if jsonb_typeof(after_photos) <> 'array' or jsonb_array_length(after_photos) not between 1 and 8 then
    raise exception 'Quick resolution requires 1 to 8 after photos';
  end if;
  if length(corrective_action) not between 1 and 10000 then
    raise exception 'Corrective action must contain 1 to 10000 characters';
  end if;

  perform public.eso_mutate_v621(
    p_actor,
    p_report,
    'create',
    null,
    (p_data - 'beforePhotos' - 'afterPhotos' - 'correctiveAction') ||
      jsonb_build_object('photos',before_photos,'remove_photos','[]'::jsonb)
  );

  result := public.eso_mutate_v621(
    p_actor,
    p_report,
    'complete',
    1,
    jsonb_build_object(
      'correctiveAction',corrective_action,
      'photos',after_photos,
      'remove_photos','[]'::jsonb
    )
  );
  return result;
end
$$;

revoke all on function public.eso_create_resolved_v625(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.eso_create_resolved_v625(uuid,uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
