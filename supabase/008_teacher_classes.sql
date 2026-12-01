-- 008 Teachers create their own classes
-- An approved teacher can create a class, add learners (typed or from an
-- Excel class list) and remove learners who leave. The teacher is linked to
-- the class automatically, and the school admin can still see it.
-- Safe to run more than once.

-- Who created the class (null = created by the admin / import).
alter table classes add column if not exists created_by uuid references auth.users(id) on delete set null;

-- Adds learners to a class. Learners with a learner number that already
-- exists in the school are re-used (same child, new class), so there are
-- no duplicates. Returns how many were enrolled.
-- p_learners: [{ "first_name": "Ayanda", "last_name": "Dlamini", "learner_number": "9-001" }, ...]
create or replace function enrol_learners_internal(p_class_id uuid, p_school_id uuid, p_learners jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  fname text;
  lname text;
  num text;
  lrn uuid;
  added int := 0;
begin
  for item in select * from jsonb_array_elements(coalesce(p_learners, '[]'::jsonb)) loop
    fname := nullif(trim(item->>'first_name'), '');
    lname := nullif(trim(item->>'last_name'), '');
    num   := nullif(trim(item->>'learner_number'), '');
    if fname is null or lname is null then
      raise exception 'Every learner needs a first name and a surname.';
    end if;

    lrn := null;
    if num is not null then
      select id into lrn from learners where school_id = p_school_id and learner_number = num;
    end if;
    if lrn is null then
      insert into learners (school_id, learner_number, first_name, last_name)
      values (p_school_id, num, fname, lname)
      returning id into lrn;
    else
      update learners set active = true where id = lrn;
    end if;

    insert into class_enrolments (class_id, learner_id)
    values (p_class_id, lrn)
    on conflict (class_id, learner_id) do update set left_on = null;
    added := added + 1;
  end loop;
  return added;
end $$;
revoke all on function enrol_learners_internal(uuid, uuid, jsonb) from public, authenticated;

-- ---------- Create a class ---------------------------------------------
-- p_subject_name: an existing subject, or a new one (e.g. 'Natural Sciences').
create or replace function create_teacher_class(
  p_school_id uuid,
  p_subject_name text,
  p_grade int,
  p_name text,
  p_learners jsonb default '[]'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  subj uuid;
  plan uuid;
  cls uuid;
  yr int := extract(year from current_date)::int;
begin
  if not is_school_member(p_school_id) then
    raise exception 'You need to be an approved teacher at this school.';
  end if;
  if coalesce(trim(p_subject_name), '') = '' then raise exception 'Choose a subject.'; end if;
  if p_grade is null or p_grade not between 0 and 12 then raise exception 'Choose a grade.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Give the class a name.'; end if;
  if exists (select 1 from classes c join class_teachers ct on ct.class_id = c.id
             where c.school_id = p_school_id and c.year = yr and ct.teacher_id = auth.uid()
               and lower(c.name) = lower(trim(p_name))) then
    raise exception 'You already have a class called "%".', trim(p_name);
  end if;

  select id into subj from subjects where lower(name) = lower(trim(p_subject_name));
  if subj is null then
    insert into subjects (name) values (initcap(trim(p_subject_name))) returning id into subj;
  end if;

  -- The ATP for this subject and grade that is running now (the school's own copy first).
  select id into plan from atp_plans
  where subject_id = subj and grade = p_grade and year = yr
    and (school_id = p_school_id or school_id is null)
    and term_start <= current_date
  order by term_start desc, (school_id is null) limit 1;

  insert into classes (school_id, subject_id, grade, name, year, atp_plan_id, created_by)
  values (p_school_id, subj, p_grade, trim(p_name), yr, plan, auth.uid())
  returning id into cls;

  insert into class_teachers (class_id, teacher_id) values (cls, auth.uid());

  perform enrol_learners_internal(cls, p_school_id, p_learners);
  return cls;
end $$;

-- ---------- Add learners to a class later ------------------------------
create or replace function add_class_learners(p_class_id uuid, p_learners jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  school uuid;
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  if jsonb_array_length(coalesce(p_learners, '[]'::jsonb)) = 0 then raise exception 'Add at least one learner.'; end if;
  select school_id into school from classes where id = p_class_id;
  return enrol_learners_internal(p_class_id, school, p_learners);
end $$;

-- ---------- A learner leaves the class ---------------------------------
-- Keeps their marks and attendance; they just stop appearing in the class.
create or replace function remove_class_learner(p_class_id uuid, p_learner_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  update class_enrolments set left_on = current_date
  where class_id = p_class_id and learner_id = p_learner_id and left_on is null;
end $$;

-- ---------- Rename a class ---------------------------------------------
create or replace function rename_class(p_class_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Give the class a name.'; end if;
  update classes set name = trim(p_name) where id = p_class_id;
end $$;

revoke all on function create_teacher_class(uuid, text, int, text, jsonb) from public;
revoke all on function add_class_learners(uuid, jsonb)                     from public;
revoke all on function remove_class_learner(uuid, uuid)                    from public;
revoke all on function rename_class(uuid, text)                            from public;
grant execute on function create_teacher_class(uuid, text, int, text, jsonb) to authenticated;
grant execute on function add_class_learners(uuid, jsonb)                     to authenticated;
grant execute on function remove_class_learner(uuid, uuid)                    to authenticated;
grant execute on function rename_class(uuid, text)                            to authenticated;
