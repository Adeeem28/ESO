begin;
set local lock_timeout = '5s';

alter table public.eso_reports
  add column good_observation boolean not null default false,
  drop constraint eso_reports_status_check,
  add constraint eso_reports_status_check check (status in ('open','assigned','in_progress','waiting','completed','closed','rejected'));
alter table public.maintenance_tasks
  drop constraint maintenance_tasks_status_check,
  add constraint maintenance_tasks_status_check check (status in ('unassigned','assigned','in_progress','waiting','completed','rejected'));

-- Preserve the installed tenant, revision, attachment and audit checks. Abort if
-- any of the expected definitions has changed since the previous migration.
do $migration$
declare patch record; definition text;
begin
  for patch in select * from (values
    ('eso_mutate_v621', $a$and active and role <> 'employee' for share$a$, $a$and active for share$a$),
    ('eso_mutate_v621', 'Choose an active non-Employee user from this plant', 'Choose an active employee from this plant'),
    ('eso_mutate_v621', 'if not resolver then', $a$if not resolver and not (actor.role='employee' and p_action in ('start','complete') and t.assigned_to is not distinct from actor.id and t.status in ('assigned','in_progress','waiting')) then$a$),
    ('eso_mutate_v621', 'if not found or r.reclassified_to_voe then', $a$if not found or r.reclassified_to_voe or r.status='rejected' or (r.good_observation and p_action<>'edit') then$a$),
    ('eso_classify_v622', 'if not found or r.reclassified_to_voe then', $a$if not found or r.reclassified_to_voe or r.status='rejected' then$a$),
    ('eso_toggle_star_v625', 'and not reclassified_to_voe for update', $a$and not reclassified_to_voe and status<>'rejected' for update$a$),
    ('eso_set_completion_resolver_v622', $a$if r.status not in ('completed','closed') then$a$, $a$if r.good_observation or r.status not in ('completed','closed') then$a$),
    ('eso_metrics_v628', 'and not r.reclassified_to_voe', $a$and not r.reclassified_to_voe and r.status<>'rejected'$a$),
    ('eso_report_page_v628', 'and not r.reclassified_to_voe', $a$and not r.reclassified_to_voe and (r.status<>'rejected' or p_filter->>'status'='Rejected' or p_filter->>'mine'='true')$a$),
    ('eso_report_page_v628', $a$case when r.status in ('completed','closed')$a$, $a$case when r.status='rejected' then 'Rejected' when r.status in ('completed','closed')$a$)
  ) as changes(fn,old_text,new_text) loop
    select pg_get_functiondef(p.oid) into strict definition from pg_proc p
      where p.pronamespace='public'::regnamespace and p.proname=patch.fn;
    if strpos(definition,patch.old_text)=0 then
      raise exception 'Unexpected definition of %: missing %',patch.fn,patch.old_text;
    end if;
    execute replace(definition,patch.old_text,patch.new_text);
  end loop;
end
$migration$;

-- No invented corrective action or resolver credit for a positive observation.
create function public.eso_update_v629(p_actor uuid,p_report uuid,p_action text,p_expected_version integer,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 a public.employees%rowtype;
 r public.eso_reports%rowtype;
 t public.maintenance_tasks%rowtype;
 note text := btrim(coalesce(p_data->>'note',''));
 previous_status text;
begin
 if p_action='observation' then
   perform public.eso_mutate_v621(p_actor,p_report,'create',null,
     (p_data-'photos'-'remove_photos') || jsonb_build_object('urgency','low'));
   update public.eso_reports set good_observation=true, status='completed',completed_at=reported_at
     where id=p_report returning * into strict r;
   previous_status:='open';
   note:='Good observation';
 else
   select e.* into a from public.employees e join public.companies c on c.id=e.company_id and c.active
     join public.plants p on p.id=e.plant_id and p.company_id=e.company_id and p.active
     where e.id=p_actor and e.active for share of e;
   if not found then raise exception 'Inactive user' using errcode='42501'; end if;
   select * into r from public.eso_reports where id=p_report and company_id=a.company_id
     and (plant_id=a.plant_id or a.role='super_admin') and not reclassified_to_voe and status<>'rejected' for update;
   if not found or not exists(select 1 from public.plants where id=r.plant_id and company_id=a.company_id and active)
     then raise exception 'ESO unavailable' using errcode='42501'; end if;
   if p_expected_version is distinct from r.revision then raise exception 'ESO changed' using errcode='40001'; end if;
   select * into t from public.maintenance_tasks where eso_report_id=r.id and company_id=r.company_id and plant_id=r.plant_id for update;
   previous_status:=r.status;
   if length(note) not between 1 and 2000 then raise exception 'Enter a note of up to 2000 characters.'; end if;
   if p_action='comment' then
     if t.assigned_to is distinct from a.id or t.status not in ('assigned','in_progress','waiting') or r.status not in ('assigned','in_progress','waiting')
       then raise exception 'Active assignment required' using errcode='42501'; end if;
     update public.eso_reports set updated_at=now() where id=r.id returning * into r;
   elsif p_action='reject' then
     if a.role not in ('management','admin','super_admin') then raise exception 'Manager role required' using errcode='42501'; end if;
     update public.maintenance_tasks set status='rejected',due_at=null where id=t.id;
     update public.eso_reports set status='rejected' where id=r.id returning * into r;
   else raise exception 'Unknown action'; end if;
 end if;
 if p_action<>'comment' then
   insert into public.eso_status_history(company_id,plant_id,eso_report_id,old_status,new_status,changed_by,note)
   values(r.company_id,r.plant_id,r.id,previous_status,r.status,p_actor,note);
 end if;
 insert into public.eso_audit_events(eso_report_id,company_id,plant_id,actor_id,action,old_values,new_values)
 values(r.id,r.company_id,r.plant_id,p_actor,p_action,jsonb_build_object('report',jsonb_build_object('status',previous_status)),
   jsonb_build_object('report',jsonb_build_object('status',r.status),'note',note));
 return jsonb_build_object('id',r.id,'report_no',r.report_no,'revision',r.revision);
end $$;
revoke all on function public.eso_update_v629(uuid,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.eso_update_v629(uuid,uuid,text,integer,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
