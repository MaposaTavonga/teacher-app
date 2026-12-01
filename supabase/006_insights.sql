-- =====================================================================
-- 006: Insights and remedy plans
-- Run in the Supabase SQL editor after 005.
-- =====================================================================

-- 1. Each learner's score per topic PER ASSESSMENT, with the date.
--    Used to compare before and after a remedy plan.
create or replace view learner_topic_assessment_scores with (security_invoker = true) as
select t.class_id,
       m.learner_id,
       q.topic_id,
       q.assessment_id,
       a.assessment_date,
       round(100 * sum(m.mark) / nullif(sum(q.max_marks), 0), 1) as percent
from learner_question_marks m
join assessment_questions q on q.id = m.question_id
join tasks t on t.id = m.task_id
join assessments a on a.id = q.assessment_id
where q.topic_id is not null
group by t.class_id, m.learner_id, q.topic_id, q.assessment_id, a.assessment_date;

-- 2. Plans get a note, a start date and a completion time.
alter table remedy_plans add column if not exists note text;
alter table remedy_plans add column if not exists started_on date not null default current_date;
alter table remedy_plans add column if not exists completed_at timestamptz;

-- 3. Start a remedy plan in one step (all or nothing).
-- p_learners: [{"learner_id":"...","reason":"missed_lessons"|"struggled","baseline":35.0}, ...]
-- p_actions:  ['catch_up_pack','re_teach','informal_task','study_partners','materials','individual_support']
-- p_pairs:    [{"learner_a":"...","learner_b":"...","a_helps_with":"<topic>","b_helps_with":"<topic or null>"}, ...]
create or replace function create_remedy_plan(
  p_class_id uuid,
  p_topic_id uuid,
  p_learners jsonb,
  p_actions text[],
  p_follow_up date,
  p_note text default null,
  p_pairs jsonb default '[]'
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_l jsonb;
  v_p jsonb;
  v_action text;
begin
  if not teaches_class(p_class_id) then
    raise exception 'You can only plan support for classes you teach.';
  end if;
  if p_topic_id is null then
    raise exception 'Choose the topic this plan is for.';
  end if;
  if jsonb_array_length(coalesce(p_learners, '[]')) = 0 then
    raise exception 'Choose at least one learner.';
  end if;
  if p_actions is null or array_length(p_actions, 1) is null then
    raise exception 'Choose at least one action.';
  end if;

  insert into remedy_plans (class_id, topic_id, status, follow_up_date, created_by, note, started_on)
  values (p_class_id, p_topic_id, 'running', p_follow_up, auth.uid(), nullif(trim(p_note), ''), current_date)
  returning id into v_id;

  foreach v_action in array p_actions loop
    insert into remedy_actions (plan_id, kind) values (v_id, v_action::remedy_kind);
  end loop;

  for v_l in select * from jsonb_array_elements(p_learners) loop
    if not exists (select 1 from class_enrolments where class_id = p_class_id and learner_id = (v_l ->> 'learner_id')::uuid) then
      raise exception 'A learner in the plan is not in this class.';
    end if;
    insert into remedy_learners (plan_id, learner_id, reason, baseline_percent)
    values (v_id, (v_l ->> 'learner_id')::uuid, coalesce(v_l ->> 'reason', 'struggled')::gap_reason,
            nullif(v_l ->> 'baseline', '')::numeric);
  end loop;

  for v_p in select * from jsonb_array_elements(coalesce(p_pairs, '[]')) loop
    insert into study_pairs (plan_id, learner_a, learner_b, a_helps_with, b_helps_with, approved)
    values (v_id, (v_p ->> 'learner_a')::uuid, (v_p ->> 'learner_b')::uuid,
            nullif(v_p ->> 'a_helps_with', '')::uuid, nullif(v_p ->> 'b_helps_with', '')::uuid, true);
  end loop;

  return v_id;
end;
$$;
grant execute on function create_remedy_plan(uuid, uuid, jsonb, text[], date, text, jsonb) to authenticated;
