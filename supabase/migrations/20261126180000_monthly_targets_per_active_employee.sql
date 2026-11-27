-- Monthly ESO target rates per active employee, scoped to company and plant.
begin;

create table if not exists public.eso_monthly_targets(
  company_id uuid not null references public.companies(id) on delete cascade,
  plant_id uuid not null,
  calendar_month smallint not null check(calendar_month between 1 and 12),
  target_per_employee numeric(6,2) not null check(target_per_employee between 0 and 100),
  updated_by uuid references public.employees(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key(company_id,plant_id,calendar_month),
  constraint eso_monthly_targets_plant_fkey foreign key(company_id,plant_id)
    references public.plants(company_id,id) on delete cascade
);

create index if not exists eso_monthly_targets_updated_by_idx
  on public.eso_monthly_targets(updated_by);

alter table public.eso_monthly_targets enable row level security;
revoke all on public.eso_monthly_targets from public,anon,authenticated;
grant select,insert,update,delete on public.eso_monthly_targets to service_role;

insert into public.eso_monthly_targets(company_id,plant_id,calendar_month,target_per_employee)
select p.company_id,p.id,v.month,v.target
from public.plants p
cross join (values
  (10,1.50::numeric),(11,1.59),(12,1.68),(1,1.77),(2,1.86),(3,1.95),
  (4,2.04),(5,2.13),(6,2.22),(7,2.31),(8,2.40),(9,2.50)
) as v(month,target)
on conflict(company_id,plant_id,calendar_month) do nothing;

commit;
