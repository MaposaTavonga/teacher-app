-- =====================================================================
-- 005: Assessment Studio
-- Run in the Supabase SQL editor after 004.
--
-- Model
--   assessments            one paper (e.g. "Probability test"), set once
--   tasks                  one row per CLASS that writes it (existing table,
--                          now linked with assessment_id)
--   assessment_questions   the paper's questions: marks, CAPS topic, and
--                          optional cognitive level (shared by all classes)
--   task_results           each learner's total, or absent (existing table)
--   learner_question_marks each learner's mark per question
--   assessment_files       question paper, memo, other (private storage)
--
-- Built so AI can be added later without rebuilding:
--   * questions carry source ('teacher' | 'ai') and confirmed flags, so
--     AI-suggested questions can be reviewed before they count
--   * assessments.metadata holds extra structured data (jsonb)
--   * results views give clean, aggregated numbers (no names)
--   * schools.ai_enabled is OFF by default. No learner-related data may be
--     sent to an AI service until the school has reviewed the provider's
--     data handling, retention and security, and switched it on.
-- =====================================================================

-- ---------- 0. AI governance switch (off until the school approves) ----------
alter table schools add column if not exists ai_enabled boolean not null default false;
alter table schools add column if not exists ai_enabled_at timestamptz;
alter table schools add column if not exists ai_enabled_by uuid references profiles(id);
comment on column schools.ai_enabled is
  'Off by default. Must stay false until the school has reviewed the AI provider''s data handling, retention and security (POPIA). No learner-related data may be sent to an AI service while false.';

-- ---------- 1. Assessments ----------
create table if not exists assessments (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references schools(id) on delete cascade,
  subject_id      uuid not null references subjects(id),
  grade           smallint not null check (grade between 0 and 12),
  title           text not null check (length(trim(title)) > 0),
  type            task_type not null default 'informal',
  is_formal       boolean generated always as (type <> 'informal') stored,
  assessment_date date not null,
  total_marks     numeric(6,2) not null check (total_marks > 0),
  pass_percent    numeric(5,2) not null default 50 check (pass_percent between 0 and 100),
  metadata        jsonb not null default '{}',
  created_by      uuid not null references profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists assessments_school_date_idx on assessments (school_id, assessment_date desc);

-- Each class that writes the assessment gets a task row.
alter table tasks add column if not exists assessment_id uuid references assessments(id) on delete cascade;
create unique index if not exists tasks_assessment_class_uq on tasks (assessment_id, class_id) where assessment_id is not null;

-- ---------- 2. Questions (shared by all classes writing the assessment) ----------
create table if not exists assessment_questions (
  id              uuid primary key default gen_random_uuid(),
  assessment_id   uuid not null references assessments(id) on delete cascade,
  label           text not null,                        -- 'Q1', '2.3'
  position        smallint not null,
  max_marks       numeric(6,2) not null check (max_marks > 0),
  topic_id        uuid references topics(id),
  cognitive_level smallint check (cognitive_level between 1 and 4),
  source          text not null default 'teacher' check (source in ('teacher', 'ai')),
  confirmed       boolean not null default true,        -- AI suggestions start false
  unique (assessment_id, label)
);
create index if not exists assessment_questions_topic_idx on assessment_questions (topic_id);

-- ---------- 3. Marks per question ----------
create table if not exists learner_question_marks (
  task_id     uuid not null references tasks(id) on delete cascade,
  question_id uuid not null references assessment_questions(id) on delete cascade,
  learner_id  uuid not null references learners(id) on delete cascade,
  mark        numeric(6,2) not null check (mark >= 0),
  primary key (question_id, learner_id)
);
create index if not exists lqm_task_idx on learner_question_marks (task_id);
create index if not exists lqm_learner_idx on learner_question_marks (learner_id);

-- A question mark can't exceed the question's marks, and must belong to the same assessment.
create or replace function check_question_mark() returns trigger
language plpgsql as $$
declare v_max numeric; v_q_assessment uuid; v_t_assessment uuid;
begin
  select max_marks, assessment_id into v_max, v_q_assessment from assessment_questions where id = new.question_id;
  select assessment_id into v_t_assessment from tasks where id = new.task_id;
  if v_q_assessment is distinct from v_t_assessment then
    raise exception 'Question does not belong to this assessment.';
  end if;
  if new.mark > v_max then
    raise exception 'Mark % is more than the % marks for this question.', new.mark, v_max;
  end if;
  return new;
end;
$$;
drop trigger if exists check_question_mark on learner_question_marks;
create trigger check_question_mark before insert or update on learner_question_marks
  for each row execute function check_question_mark();

-- A total can't exceed the task's total marks.
create or replace function check_task_result_total() returns trigger
language plpgsql as $$
declare v_total numeric;
begin
  if new.total_mark is null then return new; end if;
  select total_marks into v_total from tasks where id = new.task_id;
  if new.total_mark > v_total then
    raise exception 'Mark % is more than the total of %.', new.total_mark, v_total;
  end if;
  return new;
end;
$$;
drop trigger if exists check_task_result_total on task_results;
create trigger check_task_result_total before insert or update on task_results
  for each row execute function check_task_result_total();

-- ---------- 4. Files (question paper, memo) ----------
create table if not exists assessment_files (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  kind          text not null check (kind in ('paper', 'memo', 'other')),
  file_name     text not null,
  storage_path  text not null unique,                   -- <assessment_id>/<file>
  uploaded_by   uuid not null references profiles(id),
  created_at    timestamptz not null default now()
);
create index if not exists assessment_files_assessment_idx on assessment_files (assessment_id);

-- ---------- 5. Access rules ----------
create or replace function teaches_assessment(p_assessment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tasks t where t.assessment_id = p_assessment and teaches_class(t.class_id));
$$;

create or replace function can_manage_assessment(p_assessment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select teaches_assessment(p_assessment)
      or exists (select 1 from assessments a where a.id = p_assessment and a.created_by = auth.uid());
$$;

alter table assessments            enable row level security;
alter table assessment_questions   enable row level security;
alter table learner_question_marks enable row level security;
alter table assessment_files       enable row level security;

create policy read_assessments on assessments for select to authenticated
  using (created_by = auth.uid() or teaches_assessment(id));
create policy create_assessments on assessments for insert to authenticated
  with check (created_by = auth.uid() and is_school_member(school_id));
create policy update_assessments on assessments for update to authenticated
  using (can_manage_assessment(id)) with check (can_manage_assessment(id));
create policy delete_assessments on assessments for delete to authenticated
  using (can_manage_assessment(id));

create policy manage_questions on assessment_questions for all to authenticated
  using (can_manage_assessment(assessment_id)) with check (can_manage_assessment(assessment_id));

create policy manage_question_marks on learner_question_marks for all to authenticated
  using (exists (select 1 from tasks t where t.id = task_id and teaches_class(t.class_id)))
  with check (exists (select 1 from tasks t where t.id = task_id and teaches_class(t.class_id)));

create policy read_files on assessment_files for select to authenticated
  using (can_manage_assessment(assessment_id));
create policy add_files on assessment_files for insert to authenticated
  with check (can_manage_assessment(assessment_id) and uploaded_by = auth.uid());
create policy remove_files on assessment_files for delete to authenticated
  using (can_manage_assessment(assessment_id));

-- ---------- 6. Create an assessment for several classes in one step ----------
-- p_questions: [{"label":"Q1","max_marks":5,"topic_id":"...","cognitive_level":null}, ...]
-- With questions, the total is the sum of the question marks.
create or replace function create_assessment(
  p_title text,
  p_type task_type,
  p_date date,
  p_total numeric,
  p_pass numeric,
  p_class_ids uuid[],
  p_questions jsonb default '[]'
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_school uuid; v_subject uuid; v_grade smallint;
  v_count int;
  v_total numeric := p_total;
  v_q jsonb;
  v_pos int := 0;
  v_class uuid;
begin
  if auth.uid() is null then raise exception 'You need to be logged in.'; end if;
  if p_class_ids is null or array_length(p_class_ids, 1) is null then
    raise exception 'Choose at least one class.';
  end if;

  -- All classes must be the teacher's own, and the same subject and grade.
  select count(*), min(school_id::text)::uuid, min(subject_id::text)::uuid, min(grade)
    into v_count, v_school, v_subject, v_grade
  from classes where id = any(p_class_ids) and teaches_class(id);
  if v_count <> array_length(p_class_ids, 1) then
    raise exception 'You can only set assessments for classes you teach.';
  end if;
  if (select count(distinct (subject_id, grade)) from classes where id = any(p_class_ids)) > 1 then
    raise exception 'All classes must be the same subject and grade.';
  end if;

  if jsonb_array_length(coalesce(p_questions, '[]')) > 0 then
    select sum((q ->> 'max_marks')::numeric) into v_total from jsonb_array_elements(p_questions) q;
  end if;
  if v_total is null or v_total <= 0 then raise exception 'Total marks must be more than 0.'; end if;

  insert into assessments (school_id, subject_id, grade, title, type, assessment_date, total_marks, pass_percent, created_by)
  values (v_school, v_subject, v_grade, trim(p_title), p_type, p_date, v_total, coalesce(p_pass, 50), auth.uid())
  returning id into v_id;

  for v_q in select * from jsonb_array_elements(coalesce(p_questions, '[]')) loop
    v_pos := v_pos + 1;
    insert into assessment_questions (assessment_id, label, position, max_marks, topic_id, cognitive_level)
    values (v_id,
            coalesce(nullif(trim(v_q ->> 'label'), ''), 'Q' || v_pos),
            v_pos,
            (v_q ->> 'max_marks')::numeric,
            nullif(v_q ->> 'topic_id', '')::uuid,
            nullif(v_q ->> 'cognitive_level', '')::smallint);
  end loop;

  foreach v_class in array p_class_ids loop
    insert into tasks (class_id, title, type, task_date, total_marks, pass_percent, status, created_by, assessment_id)
    values (v_class, trim(p_title), p_type, p_date, v_total, coalesce(p_pass, 50), 'open', auth.uid(), v_id);
  end loop;

  return v_id;
end;
$$;
grant execute on function create_assessment(text, task_type, date, numeric, numeric, uuid[], jsonb) to authenticated;

-- ---------- 7. Save a class's marks in one transaction ----------
-- p_entries: [{"learner_id":"...","absent":false,"total":12,"questions":{"<question_id>":5,...}}, ...]
-- * absent            -> recorded as absent (never counted as 0)
-- * question marks    -> total is their sum
-- * only a total      -> total stored
-- * nothing           -> mark removed (not captured)
create or replace function save_class_marks(p_task_id uuid, p_entries jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_task tasks%rowtype;
  v_e jsonb;
  v_learner uuid;
  v_absent boolean;
  v_total numeric;
  v_qid text;
  v_mark text;
  v_has_q boolean;
  v_enrolled int;
  v_captured int;
begin
  select * into v_task from tasks where id = p_task_id;
  if not found or not teaches_class(v_task.class_id) then
    raise exception 'You can only capture marks for classes you teach.';
  end if;

  for v_e in select * from jsonb_array_elements(coalesce(p_entries, '[]')) loop
    v_learner := (v_e ->> 'learner_id')::uuid;
    v_absent := coalesce((v_e ->> 'absent')::boolean, false);

    if not exists (select 1 from class_enrolments where class_id = v_task.class_id and learner_id = v_learner) then
      raise exception 'A learner in the marks is not in this class.';
    end if;

    if v_absent then
      delete from learner_question_marks where task_id = p_task_id and learner_id = v_learner;
      insert into task_results (task_id, learner_id, total_mark, is_absent, captured_by, captured_at)
      values (p_task_id, v_learner, null, true, auth.uid(), now())
      on conflict (task_id, learner_id) do update
        set total_mark = null, is_absent = true, captured_by = auth.uid(), captured_at = now();
      continue;
    end if;

    v_has_q := false;
    if jsonb_typeof(v_e -> 'questions') = 'object' then
      for v_qid, v_mark in select key, value #>> '{}' from jsonb_each(v_e -> 'questions') loop
        if v_mark is null or v_mark = '' then
          delete from learner_question_marks where question_id = v_qid::uuid and learner_id = v_learner;
        else
          v_has_q := true;
          insert into learner_question_marks (task_id, question_id, learner_id, mark)
          values (p_task_id, v_qid::uuid, v_learner, v_mark::numeric)
          on conflict (question_id, learner_id) do update set mark = excluded.mark, task_id = excluded.task_id;
        end if;
      end loop;
    end if;

    if v_has_q then
      select sum(mark) into v_total from learner_question_marks where task_id = p_task_id and learner_id = v_learner;
    else
      v_total := nullif(v_e ->> 'total', '')::numeric;
    end if;

    if v_total is null then
      delete from task_results where task_id = p_task_id and learner_id = v_learner;
    else
      insert into task_results (task_id, learner_id, total_mark, is_absent, captured_by, captured_at)
      values (p_task_id, v_learner, v_total, false, auth.uid(), now())
      on conflict (task_id, learner_id) do update
        set total_mark = excluded.total_mark, is_absent = false, captured_by = auth.uid(), captured_at = now();
    end if;
  end loop;

  select count(*) into v_enrolled from class_enrolments where class_id = v_task.class_id and left_on is null;
  select count(*) into v_captured from task_results r
    join class_enrolments e on e.learner_id = r.learner_id and e.class_id = v_task.class_id and e.left_on is null
    where r.task_id = p_task_id and (r.is_absent or r.total_mark is not null);

  update tasks set status = case when v_enrolled > 0 and v_captured >= v_enrolled then 'captured'::task_status else 'open'::task_status end
  where id = p_task_id;

  return jsonb_build_object('enrolled', v_enrolled, 'captured', v_captured);
end;
$$;
grant execute on function save_class_marks(uuid, jsonb) to authenticated;

-- ---------- 8. Results views (aggregated, no names: reusable by reports and, later, AI) ----------
create or replace view assessment_class_results with (security_invoker = true) as
select t.assessment_id,
       t.id as task_id,
       t.class_id,
       (select count(*) from class_enrolments e where e.class_id = t.class_id and e.left_on is null) as enrolled,
       count(r.learner_id) filter (where r.is_absent or r.total_mark is not null) as captured,
       count(r.learner_id) filter (where r.is_absent) as absent,
       count(r.learner_id) filter (where r.total_mark is not null) as marked,
       round(avg(100 * r.total_mark / t.total_marks), 1) as average_percent,
       count(r.learner_id) filter (where 100 * r.total_mark / t.total_marks >= coalesce(t.pass_percent, 50)) as passed,
       count(r.learner_id) filter (where 100 * r.total_mark / t.total_marks < coalesce(t.pass_percent, 50)) as below_pass,
       round(max(100 * r.total_mark / t.total_marks), 1) as highest_percent,
       round(min(100 * r.total_mark / t.total_marks), 1) as lowest_percent
from tasks t
left join task_results r on r.task_id = t.id
where t.assessment_id is not null
group by t.id;

create or replace view assessment_question_results with (security_invoker = true) as
select q.assessment_id,
       m.task_id,
       q.id as question_id,
       q.label,
       q.position,
       q.topic_id,
       q.max_marks,
       count(m.learner_id) as attempts,
       round(100 * sum(m.mark) / nullif(count(m.learner_id) * q.max_marks, 0), 1) as average_percent
from assessment_questions q
join learner_question_marks m on m.question_id = q.id
group by q.id, m.task_id;

-- The topic map (from 001) now reads question marks from the Studio tables.
create or replace view learner_topic_scores with (security_invoker = true) as
select t.class_id,
       m.learner_id,
       q.topic_id,
       round(100 * sum(m.mark) / nullif(sum(q.max_marks), 0), 1) as percent,
       count(distinct t.id) as tasks_counted
from learner_question_marks m
join assessment_questions q on q.id = m.question_id
join tasks t on t.id = m.task_id
where q.topic_id is not null
group by t.class_id, m.learner_id, q.topic_id;

-- ---------- 9. Private storage for papers and memos ----------
-- Files are stored at <assessment_id>/<file name>.
insert into storage.buckets (id, name, public)
values ('assessment-files', 'assessment-files', false)
on conflict (id) do nothing;

create policy assessment_files_read on storage.objects for select to authenticated
  using (bucket_id = 'assessment-files' and can_manage_assessment(((storage.foldername(name))[1])::uuid));
create policy assessment_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'assessment-files' and can_manage_assessment(((storage.foldername(name))[1])::uuid));
create policy assessment_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assessment-files' and can_manage_assessment(((storage.foldername(name))[1])::uuid));
