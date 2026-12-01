-- 015 Parent side: parents are found by their cellphone number (no code to type)
--   * A learner can add "My parent's number" in their app.
--   * The school's records (guardians imported with the class list) also count.
--   * When a parent's number matches, a link request goes to the child's
--     teacher, who confirms it with one tap (until SMS checks are switched on).
--   * Parent codes still work as a backup.
-- Needs 007, 009, 012. Safe to run more than once.

alter table learners add column if not exists parent_phone text;
alter table family_join_requests add column if not exists matched_by text;

-- Create pending link requests between one parent account and every learner whose
-- parent number matches. Skips links that exist, are pending, or were declined.
create or replace function create_phone_matches(p_parent uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  ph text;
  nm text;
  r record;
  made int := 0;
begin
  select norm_phone(phone), full_name into ph, nm from profiles where id = p_parent;
  if ph is null or length(ph) < 9 then return 0; end if;
  -- Teachers and learners are not parent accounts.
  if exists (select 1 from learners where user_id = p_parent) then return 0; end if;

  for r in
    select distinct l.id as learner_id,
           case when norm_phone(l.parent_phone) = ph then 'learner_phone' else 'school_record' end as how
    from learners l
    where l.active and l.user_id is distinct from p_parent
      and (norm_phone(l.parent_phone) = ph
           or exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
                      where lg.learner_id = l.id and norm_phone(g.phone) = ph))
  loop
    if exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
               where lg.learner_id = r.learner_id and g.user_id = p_parent) then
      continue;
    end if;
    insert into family_join_requests (learner_id, user_id, full_name, phone, relationship, matched_by)
    values (r.learner_id, p_parent, coalesce(nm, 'Parent'), ph, null, r.how)
    on conflict (learner_id, user_id) do nothing;
    if found then made := made + 1; end if;
  end loop;
  return made;
end $$;
revoke all on function create_phone_matches(uuid) from public, authenticated;

-- Parent: look for my children now (after sign-up, and from "Check again").
create or replace function find_my_children() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform create_phone_matches(auth.uid());
  return jsonb_build_object(
    'phone', (select phone from profiles where id = auth.uid()),
    'linked', (select count(*) from learners l where is_parent_of(l.id)),
    'pending', (select count(*) from family_join_requests where user_id = auth.uid() and status = 'pending'));
end $$;

-- Parent: change my number, then search again.
create or replace function set_my_phone(p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if norm_phone(p_phone) is null or length(norm_phone(p_phone)) < 9 then raise exception 'Enter a valid cellphone number.'; end if;
  update profiles set phone = trim(p_phone) where id = auth.uid();
  return find_my_children();
end $$;

-- Learner: "My parent's number". Matches a parent who already has an account.
create or replace function set_parent_phone(p_phone text) returns int
language plpgsql security definer set search_path = public as $$
declare
  lid uuid;
  ph text := norm_phone(p_phone);
  u record;
  made int := 0;
begin
  select id into lid from learners where user_id = auth.uid();
  if lid is null then raise exception 'Join a class first.'; end if;
  if ph is null or length(ph) < 9 then raise exception 'Enter a valid cellphone number.'; end if;
  update learners set parent_phone = trim(p_phone) where id = lid;
  for u in select id from profiles where norm_phone(phone) = ph and id <> auth.uid() loop
    made := made + create_phone_matches(u.id);
  end loop;
  return made;
end $$;

-- Parent: my children (linked) and who is still waiting for the teacher.
create or replace function my_children() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'children', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'firstName', coalesce(l.preferred_name, l.first_name),
                                  'name', trim(coalesce(l.preferred_name, l.first_name) || ' ' || coalesce(nullif(l.last_name, '-'), ''))) order by l.first_name)
                          from learners l where is_parent_of(l.id)), '[]'),
    'waiting', coalesce((select jsonb_agg(coalesce(l.preferred_name, l.first_name)) from family_join_requests r join learners l on l.id = r.learner_id
                         where r.user_id = auth.uid() and r.status = 'pending'), '[]'),
    'phone', (select phone from profiles where id = auth.uid()));
$$;

-- Attendance this term for one learner (the learner themself or a joined parent).
create or replace function learner_attendance(p_learner_id uuid default null, p_since date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  lid uuid := coalesce(p_learner_id, (select id from learners where user_id = auth.uid()));
  since date := coalesce(p_since, current_date - 91);
begin
  if lid is null or not is_me_or_my_child(lid) then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'present', (select count(*) from attendance_records ar join register_sessions rs on rs.id = ar.session_id where ar.learner_id = lid and rs.session_date >= since and ar.status = 'present'),
    'late',    (select count(*) from attendance_records ar join register_sessions rs on rs.id = ar.session_id where ar.learner_id = lid and rs.session_date >= since and ar.status = 'late'),
    'absent',  (select count(*) from attendance_records ar join register_sessions rs on rs.id = ar.session_id where ar.learner_id = lid and rs.session_date >= since and ar.status = 'absent'),
    'absences', coalesce((select jsonb_agg(jsonb_build_object('date', rs.session_date, 'className', c.name, 'topic', t.name, 'status', ar.status) order by rs.session_date desc)
                          from attendance_records ar join register_sessions rs on rs.id = ar.session_id join classes c on c.id = rs.class_id
                          left join topics t on t.id = rs.topic_id
                          where ar.learner_id = lid and rs.session_date >= since and ar.status in ('absent', 'late')), '[]'));
end $$;

-- A parent with only a pending request counts as a parent account (opens the parent screens).
-- my_family_home() from 009 already lists 'waiting'.

revoke all on function find_my_children() from public;
revoke all on function set_my_phone(text) from public;
revoke all on function set_parent_phone(text) from public;
revoke all on function my_children() from public;
revoke all on function learner_attendance(uuid, date) from public;
grant execute on function find_my_children() to authenticated;
grant execute on function set_my_phone(text) to authenticated;
grant execute on function set_parent_phone(text) to authenticated;
grant execute on function my_children() to authenticated;
grant execute on function learner_attendance(uuid, date) to authenticated;
