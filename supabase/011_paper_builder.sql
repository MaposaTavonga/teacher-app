-- 011 Paper builder and question bank
--   * A paper is a draft question paper: sections, questions (text, marks,
--     cognitive level, CAPS topic) and a memo answer for each question.
--   * "Use as assessment" turns a paper into an assessment for its classes,
--     with one assessment question per paper question (labels 1.1, 1.2 …),
--     so capture, results and topic analysis connect automatically.
--   * The question bank is every question from the teacher's own papers.
-- Needs 005. Safe to run more than once.

create table if not exists papers (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references schools(id) on delete cascade,
  subject_id       uuid not null references subjects(id),
  grade            smallint not null check (grade between 0 and 12),
  title            text not null,
  type             task_type not null default 'test',
  target_marks     numeric(6,1) not null check (target_marks > 0),
  duration_minutes int check (duration_minutes > 0),
  paper_date       date,
  class_ids        uuid[] not null default '{}',
  instructions     text,
  status           text not null default 'draft' check (status in ('draft', 'published')),
  assessment_id    uuid references assessments(id) on delete set null,
  created_by       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists paper_sections (
  id        uuid primary key default gen_random_uuid(),
  paper_id  uuid not null references papers(id) on delete cascade,
  position  int not null,
  title     text not null default ''
);

create table if not exists paper_questions (
  id              uuid primary key default gen_random_uuid(),
  paper_id        uuid not null references papers(id) on delete cascade,
  section_id      uuid not null references paper_sections(id) on delete cascade,
  position        int not null,
  text            text not null check (length(trim(text)) > 0),
  marks           numeric(5,1) not null check (marks > 0),
  cognitive_level smallint check (cognitive_level between 1 and 4),
  topic_id        uuid references topics(id) on delete set null,
  memo            text,
  created_at      timestamptz not null default now()
);
create index if not exists paper_questions_paper on paper_questions (paper_id, section_id, position);
create index if not exists papers_owner on papers (created_by, updated_at desc);

-- ---------- Only the teacher who wrote a paper can see or change it -----
alter table papers enable row level security;
alter table paper_sections enable row level security;
alter table paper_questions enable row level security;

create or replace function owns_paper(p_paper uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from papers where id = p_paper and created_by = auth.uid());
$$;

drop policy if exists own_papers on papers;
create policy own_papers on papers for all to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and is_school_member(school_id));

drop policy if exists own_paper_sections on paper_sections;
create policy own_paper_sections on paper_sections for all to authenticated
  using (owns_paper(paper_id)) with check (owns_paper(paper_id));

drop policy if exists own_paper_questions on paper_questions;
create policy own_paper_questions on paper_questions for all to authenticated
  using (owns_paper(paper_id))
  with check (owns_paper(paper_id) and exists (select 1 from paper_sections s where s.id = section_id and s.paper_id = paper_questions.paper_id));

grant select, insert, update, delete on papers, paper_sections, paper_questions to authenticated;

-- Keep updated_at fresh whenever anything in the paper changes ("Saved · draft").
create or replace function touch_paper() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update papers set updated_at = now() where id = coalesce(new.paper_id, old.paper_id);
  return coalesce(new, old);
end $$;
drop trigger if exists touch_paper_q on paper_questions;
create trigger touch_paper_q after insert or update or delete on paper_questions for each row execute function touch_paper();
drop trigger if exists touch_paper_s on paper_sections;
create trigger touch_paper_s after insert or update or delete on paper_sections for each row execute function touch_paper();

-- ---------- Question bank ----------------------------------------------
create or replace view question_bank with (security_invoker = true) as
select q.id, q.text, q.marks, q.cognitive_level, q.topic_id, t.name as topic_name, q.memo,
       p.subject_id, p.grade, p.title as paper_title, p.id as paper_id, q.created_at
from paper_questions q
join papers p on p.id = q.paper_id
left join topics t on t.id = q.topic_id;
grant select on question_bank to authenticated;

-- ---------- Turn a paper into an assessment ----------------------------
create or replace function publish_paper(p_paper_id uuid, p_class_ids uuid[], p_pass numeric default 50) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  p papers;
  qs jsonb;
  total numeric;
  aid uuid;
  bad int;
begin
  select * into p from papers where id = p_paper_id;
  if p.id is null then raise exception 'Paper not found.'; end if;
  if p.status = 'published' and p.assessment_id is not null then raise exception 'This paper is already an assessment.'; end if;
  if coalesce(array_length(p_class_ids, 1), 0) = 0 then raise exception 'Choose at least one class.'; end if;

  select count(*) into bad from classes c where c.id = any(p_class_ids) and (c.subject_id <> p.subject_id or c.grade <> p.grade);
  if bad > 0 then raise exception 'All classes must be the paper''s subject and grade.'; end if;

  select jsonb_agg(jsonb_build_object(
           'label', s.position || '.' || q.position,
           'max_marks', q.marks,
           'topic_id', q.topic_id,
           'cognitive_level', q.cognitive_level) order by s.position, q.position),
         sum(q.marks)
    into qs, total
  from paper_questions q join paper_sections s on s.id = q.section_id
  where q.paper_id = p_paper_id;
  if qs is null then raise exception 'Add at least one question first.'; end if;

  aid := create_assessment(p.title, p.type, coalesce(p.paper_date, current_date), total, p_pass, p_class_ids, qs);
  update papers set status = 'published', assessment_id = aid, class_ids = p_class_ids where id = p_paper_id;
  return aid;
end $$;
revoke all on function publish_paper(uuid, uuid[], numeric) from public;
grant execute on function publish_paper(uuid, uuid[], numeric) to authenticated;
