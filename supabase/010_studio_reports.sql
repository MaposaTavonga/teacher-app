-- 010 Studio reports
-- Remembers which reports a teacher has made, so the Studio can show
-- "reports to complete" (assessments fully marked but not yet reported).
-- The PDFs themselves are made on the phone and shared; only this record is stored.
-- Safe to run more than once.

create table if not exists studio_reports (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references classes(id) on delete cascade,
  assessment_id uuid references assessments(id) on delete cascade,  -- null for term reports
  kind          text not null check (kind in ('assessment', 'learners', 'term')),
  created_by    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists studio_reports_class on studio_reports (class_id, created_at desc);

alter table studio_reports enable row level security;

drop policy if exists see_studio_reports on studio_reports;
create policy see_studio_reports on studio_reports for select to authenticated
  using (teaches_class(class_id) or exists (select 1 from classes c where c.id = class_id and is_school_admin(c.school_id)));

drop policy if exists add_studio_reports on studio_reports;
create policy add_studio_reports on studio_reports for insert to authenticated
  with check (teaches_class(class_id) and created_by = auth.uid());

grant select, insert on studio_reports to authenticated;
