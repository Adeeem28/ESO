-- Corrective-action tasks may be assigned to any active non-Employee user
-- in the report's company and plant. Existing tenant/plant scope remains intact.
begin;

do $migration$
declare
  definition text;
begin
  select pg_get_functiondef(
    'public.eso_mutate_v621(uuid,uuid,text,integer,jsonb)'::regprocedure
  ) into definition;

  if definition is null then
    raise exception 'Required ESO mutation function is missing';
  end if;

  if position($old$and role in ('maintenance','supervisor','management')$old$ in definition) > 0 then
    definition := replace(
      definition,
      $old$and role in ('maintenance','supervisor','management')$old$,
      $new$and role <> 'employee'$new$
    );
    definition := replace(
      definition,
      $old$Choose an active Maintenance, Supervisor or Management user from this plant$old$,
      $new$Choose an active non-Employee user from this plant$new$
    );
    execute definition;
  elsif position($new$and role <> 'employee'$new$ in definition) = 0 then
    raise exception 'Unexpected ESO mutation function definition';
  end if;
end
$migration$;

commit;
