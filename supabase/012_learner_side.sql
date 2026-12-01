-- 012 Learner side
--   * Teachers release results per class; learners only see released marks.
--   * Teachers share study material (files or links) per class, optionally per topic.
--   * learner_dashboard() gives a learner (or their joined parent) everything
--     the learner screens need: own marks only, the class average, topics to
--     work on, missed lessons, study partner and material. Learners never get
--     to read other learners' rows; all of it comes through this one function.
-- Needs 007 and 009. Safe to run more than once.

-- ---------- Releasing results ------------------------------------------
alter table tasks add column if not exists results_released_at timestamptz;

create or replace function set_results_released(p_task_id uuid, p_release boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  cls uuid;
begin
  select class_id into cls from tasks where id = p_task_id;
  if cls is null or not teaches_class(cls) then raise exception 'You are not a teacher of this class.'; end if;
  update tasks set results_released_at = case when p_release then now() else null end where id = p_task_id;
end $$;
revoke all on function set_results_released(uuid, boolean) from public;
grant execute on function set_results_released(uuid, boolean) to authenticated;

-- ---------- Study material ---------------------------------------------
create table if not exists study_materials (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references classes(id) on delete cascade,
  topic_id      uuid references topics(id) on delete set null,
  title         text not null check (length(trim(title)) > 0),
  kind          text not null default 'notes' check (kind in ('notes', 'worksheet', 'past_paper', 'memo', 'video', 'link', 'other')),
  storage_path  text unique,          -- <class_id>/<file> in the study-materials bucket
  url           text,                 -- for links (e.g. a YouTube video)
  file_name     text,
  created_by    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  check (storage_path is not null or url is not null)
);
create index if not exists study_materials_class on study_materials (class_id, created_at desc);
alter table study_materials enable row level security;

drop policy if exists teacher_materials on study_materials;
create policy teacher_materials on study_materials for all to authenticated
  using (teaches_class(class_id)) with check (teaches_class(class_id));
drop policy if exists family_materials on study_materials;
create policy family_materials on study_materials for select to authenticated
  using (learner_in_class(class_id) or parent_in_class(class_id));
grant select, insert, update, delete on study_materials to authenticated;

insert into storage.buckets (id, name, public)
values ('study-materials', 'study-materials', false)
on conflict (id) do nothing;

drop policy if exists study_materials_read on storage.objects;
create policy study_materials_read on storage.objects for select to authenticated
  using (bucket_id = 'study-materials' and (
    teaches_class(((storage.foldername(name))[1])::uuid)
    or learner_in_class(((storage.foldername(name))[1])::uuid)
    or parent_in_class(((storage.foldername(name))[1])::uuid)));
drop policy if exists study_materials_upload on storage.objects;
create policy study_materials_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'study-materials' and teaches_class(((storage.foldername(name))[1])::uuid));
drop policy if exists study_materials_delete on storage.objects;
create policy study_materials_delete on storage.objects for delete to authenticated
  using (bucket_id = 'study-materials' and teaches_class(((storage.foldername(name))[1])::uuid));

-- ---------- The learner's dashboard ------------------------------------
-- p_learner_id: null = the signed-in learner; a parent passes their child's id.
create or replace function learner_dashboard(p_learner_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  lid uuid;
  res jsonb;
begin
  lid := coalesce(p_learner_id, (select id from learners where user_id = auth.uid()));
  if lid is null or not is_me_or_my_child(lid) then
    raise exception 'Not allowed.';
  end if;

  with my_classes as (
    select c.id, c.name, s.name as subject, c.grade
    from class_enrolments e join classes c on c.id = e.class_id join subjects s on s.id = c.subject_id
    where e.learner_id = lid and e.left_on is null
  ),
  my_tasks as (
    select t.id as task_id, t.class_id, t.assessment_id, t.results_released_at, a.title, a.type, a.assessment_date, a.total_marks, a.pass_percent
    from tasks t join assessments a on a.id = t.assessment_id
    where t.class_id in (select id from my_classes)
  ),
  released as (
    select mt.*, r.total_mark, coalesce(r.is_absent, false) as is_absent,
           (select round(avg(100 * r2.total_mark / nullif(mt.total_marks, 0)), 1)
              from task_results r2 where r2.task_id = mt.task_id and not r2.is_absent and r2.total_mark is not null) as class_average
    from my_tasks mt
    left join task_results r on r.task_id = mt.task_id and r.learner_id = lid
    where mt.results_released_at is not null
  ),
  -- My score per topic, from released assessments only.
  topic_scores as (
    select mt.class_id, q.topic_id, round(100 * sum(m.mark) / nullif(sum(q.max_marks), 0), 1) as percent
    from learner_question_marks m
    join assessment_questions q on q.id = m.question_id
    join my_tasks mt on mt.task_id = m.task_id and mt.results_released_at is not null
    where m.learner_id = lid and q.topic_id is not null
    group by mt.class_id, q.topic_id
  ),
  missed as (
    select rs.class_id, rs.topic_id, array_agg(rs.session_date order by rs.session_date) as dates
    from register_sessions rs join attendance_records ar on ar.session_id = rs.id
    where ar.learner_id = lid and ar.status = 'absent' and rs.topic_id is not null
      and rs.class_id in (select id from my_classes)
    group by rs.class_id, rs.topic_id
  )
  select jsonb_build_object(
    'learner', (select jsonb_build_object('id', l.id, 'firstName', coalesce(l.preferred_name, l.first_name),
                                          'name', trim(coalesce(l.preferred_name, l.first_name) || ' ' || nullif(l.last_name, '-')))
                from learners l where l.id = lid),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'subject', subject, 'grade', grade) order by name) from my_classes), '[]'),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object('title', mt.title, 'type', mt.type, 'date', mt.assessment_date, 'totalMarks', mt.total_marks,
                                          'className', c.name, 'subject', c.subject) order by mt.assessment_date)
      from my_tasks mt join my_classes c on c.id = mt.class_id
      where mt.assessment_date >= current_date and mt.results_released_at is null), '[]'),
    'results', coalesce((
      select jsonb_agg(jsonb_build_object(
               'taskId', r.task_id, 'title', r.title, 'type', r.type, 'date', r.assessment_date,
               'classId', r.class_id, 'className', c.name, 'subject', c.subject,
               'totalMarks', r.total_marks, 'passPercent', r.pass_percent,
               'mark', r.total_mark, 'absent', r.is_absent,
               'percent', case when r.total_mark is null then null else round(100 * r.total_mark / nullif(r.total_marks, 0), 1) end,
               'classAverage', r.class_average,
               'topics', coalesce((
                  select jsonb_agg(jsonb_build_object('topic', tp.name, 'percent', x.percent) order by x.percent)
                  from (select q.topic_id, round(100 * sum(m.mark) / nullif(sum(q.max_marks), 0), 1) as percent
                        from learner_question_marks m join assessment_questions q on q.id = m.question_id
                        where m.task_id = r.task_id and m.learner_id = lid and q.topic_id is not null
                        group by q.topic_id) x
                  join topics tp on tp.id = x.topic_id), '[]'))
             order by r.assessment_date desc)
      from released r join my_classes c on c.id = r.class_id), '[]'),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object(
               'classId', ts.class_id, 'className', c.name, 'subject', c.subject,
               'topicId', ts.topic_id, 'topic', tp.name, 'percent', ts.percent,
               'missedLessons', coalesce(to_jsonb(ms.dates), '[]'::jsonb)) order by ts.percent)
      from topic_scores ts join my_classes c on c.id = ts.class_id join topics tp on tp.id = ts.topic_id
      left join missed ms on ms.class_id = ts.class_id and ms.topic_id = ts.topic_id), '[]'),
    'missed', coalesce((
      select jsonb_agg(jsonb_build_object('classId', ms.class_id, 'className', c.name, 'topicId', ms.topic_id, 'topic', tp.name, 'dates', to_jsonb(ms.dates)))
      from missed ms join my_classes c on c.id = ms.class_id join topics tp on tp.id = ms.topic_id), '[]'),
    'partners', coalesce((
      select jsonb_agg(jsonb_build_object(
               'partner', coalesce(o.preferred_name, o.first_name) || ' ' || left(nullif(o.last_name, '-'), 1) || '.',
               'theyHelpWith', th.name, 'youHelpWith', yh.name, 'className', c.name))
      from study_pairs sp
      join remedy_plans rp on rp.id = sp.plan_id and rp.status in ('planned', 'running')
      join my_classes c on c.id = rp.class_id
      join learners o on o.id = case when sp.learner_a = lid then sp.learner_b else sp.learner_a end
      left join topics th on th.id = case when sp.learner_a = lid then sp.b_helps_with else sp.a_helps_with end
      left join topics yh on yh.id = case when sp.learner_a = lid then sp.a_helps_with else sp.b_helps_with end
      where sp.approved and lid in (sp.learner_a, sp.learner_b)), '[]'),
    'materials', coalesce((
      select jsonb_agg(jsonb_build_object('id', sm.id, 'title', sm.title, 'kind', sm.kind, 'classId', sm.class_id, 'className', c.name,
                                          'subject', c.subject, 'topicId', sm.topic_id, 'topic', tp.name, 'storagePath', sm.storage_path,
                                          'url', sm.url, 'fileName', sm.file_name, 'createdAt', sm.created_at) order by sm.created_at desc)
      from study_materials sm join my_classes c on c.id = sm.class_id left join topics tp on tp.id = sm.topic_id), '[]'),
    'parentCode', (select code from learner_codes where learner_id = lid),
    'parentJoined', is_parent_linked(lid)
  ) into res;
  return res;
end $$;
revoke all on function learner_dashboard(uuid) from public;
grant execute on function learner_dashboard(uuid) to authenticated;
