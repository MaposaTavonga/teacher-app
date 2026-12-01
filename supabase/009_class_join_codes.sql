-- 009 Class codes: learners join a class themselves
--   * The teacher creates a class and gets a class code (e.g. K7QM4P).
--   * A learner signs up, enters the class code and is in the class at once.
--     The teacher removes anyone who doesn't belong, and can turn joining
--     off or make a new code.
--   * Each learner gets a personal parent code (learner_codes from 007),
--     which they give their parent. The parent enters it; the teacher
--     approves the parent unless their verified phone matches the school's
--     records.
--   * One code box for everyone: redeem_code() works out whether a code is
--     a school invite (teachers), a class code (learners) or a parent code.
-- Needs 007 and 008. Safe to run more than once.

alter table classes add column if not exists join_code text;
alter table classes add column if not exists join_open boolean not null default true;
create unique index if not exists classes_join_code on classes (join_code) where join_code is not null;

-- Teacher removed this learner: they can't rejoin with the class code.
alter table class_enrolments add column if not exists removed_by uuid references auth.users(id) on delete set null;
-- How the learner got into the class.
alter table class_enrolments add column if not exists joined_with_code boolean not null default false;

-- ---------- Helpers ----------------------------------------------------
create or replace function new_class_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  raw bytea;
  c text;
  i int;
begin
  loop
    raw := uuid_send(gen_random_uuid());
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, (get_byte(raw, i) % length(alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from classes where join_code = c);
  end loop;
  return c;
end $$;
revoke all on function new_class_code() from public, authenticated;

-- Is the signed-in user a learner in this class? (for learners' own screens)
create or replace function learner_in_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from class_enrolments e join learners l on l.id = e.learner_id
                 where e.class_id = p_class and e.left_on is null and l.user_id = auth.uid());
$$;

-- Is the signed-in user a joined parent of this learner?
create or replace function is_parent_of(p_learner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
                 where lg.learner_id = p_learner and g.user_id = auth.uid());
$$;

create or replace function is_parent_linked(p_learner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
                 where lg.learner_id = p_learner and g.user_id is not null);
$$;

-- The signed-in user is this learner, or a joined parent of them.
create or replace function is_me_or_my_child(p_learner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from learners where id = p_learner and user_id = auth.uid()) or is_parent_of(p_learner);
$$;

-- A parent of a learner in this class.
create or replace function parent_in_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from class_enrolments e where e.class_id = p_class and e.left_on is null and is_parent_of(e.learner_id));
$$;

-- ---------- Learners and parents see their own basics ------------------
drop policy if exists own_learner on learners;
create policy own_learner on learners for select to authenticated
  using (user_id = auth.uid() or is_parent_of(id));

drop policy if exists own_enrolments on class_enrolments;
create policy own_enrolments on class_enrolments for select to authenticated
  using (is_me_or_my_child(learner_id));

drop policy if exists learner_classes on classes;
create policy learner_classes on classes for select to authenticated
  using (learner_in_class(id) or parent_in_class(id));

drop policy if exists own_guardian on guardians;
create policy own_guardian on guardians for select to authenticated using (user_id = auth.uid());

drop policy if exists own_guardian_links on learner_guardians;
create policy own_guardian_links on learner_guardians for select to authenticated
  using (is_me_or_my_child(learner_id));

drop policy if exists own_learner_code on learner_codes;
create policy own_learner_code on learner_codes for select to authenticated
  using (exists (select 1 from learners l where l.id = learner_id and l.user_id = auth.uid() and l.id = learner_id));

-- Teachers can see the names of learners who joined their class themselves
-- (already covered by can_see_learner). Learners can read their teacher's
-- class name only, not other learners.

-- ---------- Teacher: class code ----------------------------------------
create or replace function get_class_code(p_class_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  c text;
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  select join_code into c from classes where id = p_class_id;
  if c is null then
    c := new_class_code();
    update classes set join_code = c where id = p_class_id;
  end if;
  return c;
end $$;

create or replace function reset_class_code(p_class_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  c text := new_class_code();
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  update classes set join_code = c where id = p_class_id;
  return c;
end $$;

create or replace function set_class_joining(p_class_id uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  update classes set join_open = p_open where id = p_class_id;
end $$;

-- Removing now also blocks rejoining with the class code.
create or replace function remove_class_learner(p_class_id uuid, p_learner_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  update class_enrolments set left_on = current_date, removed_by = auth.uid()
  where class_id = p_class_id and learner_id = p_learner_id and left_on is null;
end $$;

-- Let a removed learner back in (removed by mistake).
create or replace function restore_class_learner(p_class_id uuid, p_learner_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not teaches_class(p_class_id) then raise exception 'You are not a teacher of this class.'; end if;
  update class_enrolments set left_on = null, removed_by = null
  where class_id = p_class_id and learner_id = p_learner_id;
end $$;

-- Teachers adding learners by hand also clears a removal.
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
      values (p_school_id, num, fname, lname) returning id into lrn;
    else
      update learners set active = true where id = lrn;
    end if;
    insert into class_enrolments (class_id, learner_id) values (p_class_id, lrn)
    on conflict (class_id, learner_id) do update set left_on = null, removed_by = null;
    added := added + 1;
  end loop;
  return added;
end $$;
revoke all on function enrol_learners_internal(uuid, uuid, jsonb) from public, authenticated;

-- ---------- Everyone: one code box -------------------------------------
-- Returns { kind: 'school' | 'class' | 'parent', status, name }
create or replace function redeem_code(p_code text, p_relationship text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  cls classes;
  lrn learners;
  me profiles;
  my_phone text;
  matched guardians;
  mine uuid;
  enr class_enrolments;
  fname text;
  lname text;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if v_code = '' then raise exception 'Enter a code.'; end if;
  select * into me from profiles where id = auth.uid();

  -- 1. School invite code (teachers and admins).
  if exists (select 1 from school_invites where upper(replace(code, '-', '')) = v_code
             and (expires_at is null or expires_at > now())) then
    perform join_school_with_code((select s.code from school_invites s where upper(replace(s.code, '-', '')) = v_code limit 1));
    return jsonb_build_object('kind', 'school', 'status', 'pending');
  end if;

  -- 2. Class code (learners).
  select * into cls from classes where join_code = v_code;
  if cls.id is not null then
    if not cls.join_open then raise exception 'This class isn''t accepting new learners. Ask your teacher.'; end if;
    if exists (select 1 from school_members where user_id = auth.uid() and school_id = cls.school_id) then
      raise exception 'Teachers can''t join a class as a learner.';
    end if;
    if exists (select 1 from guardians where user_id = auth.uid())
       or exists (select 1 from family_join_requests where user_id = auth.uid() and status <> 'declined') then
      raise exception 'This account is a parent account. The learner needs their own account to join a class.';
    end if;

    select * into lrn from learners where user_id = auth.uid();
    if lrn.id is not null and lrn.school_id <> cls.school_id then
      raise exception 'Your account belongs to another school.';
    end if;
    if lrn.id is null then
      fname := split_part(trim(me.full_name), ' ', 1);
      lname := nullif(trim(substr(trim(me.full_name), length(fname) + 1)), '');
      insert into learners (school_id, first_name, last_name, user_id, joined_at)
      values (cls.school_id, fname, coalesce(lname, '-'), auth.uid(), now())
      returning * into lrn;
    end if;

    select * into enr from class_enrolments where class_id = cls.id and learner_id = lrn.id;
    if enr.removed_by is not null then
      raise exception 'Your teacher removed you from this class. Speak to them if this is a mistake.';
    end if;
    insert into class_enrolments (class_id, learner_id, joined_with_code) values (cls.id, lrn.id, true)
    on conflict (class_id, learner_id) do update set left_on = null;

    -- Personal parent code for this learner.
    insert into learner_codes (learner_id, code, created_by) values (lrn.id, new_learner_code(), auth.uid())
    on conflict (learner_id) do nothing;

    return jsonb_build_object('kind', 'class', 'status', 'joined', 'name', cls.name);
  end if;

  -- 3. Parent code (formatted XXXX-XXXX in 007).
  select l.* into lrn from learner_codes lc join learners l on l.id = lc.learner_id
  where replace(lc.code, '-', '') = v_code and l.active;
  if lrn.id is not null then
    if lrn.user_id = auth.uid() then raise exception 'This is your own parent code. Give it to your parent or guardian.'; end if;

    if exists (select 1 from learners where user_id = auth.uid()) then
      raise exception 'This is a learner account. Your parent or guardian needs their own account to use this code.';
    end if;

    if is_parent_of(lrn.id) then
      return jsonb_build_object('kind', 'parent', 'status', 'linked', 'name', lrn.first_name);
    end if;

    -- Verified phone that matches the school's records → linked at once.
    select norm_phone(u.phone) into my_phone from auth.users u where u.id = auth.uid() and u.phone_confirmed_at is not null;
    if my_phone is not null then
      select g.* into matched from learner_guardians lg join guardians g on g.id = lg.guardian_id
      where lg.learner_id = lrn.id and norm_phone(g.phone) = my_phone and g.user_id is null limit 1;
      if matched.id is not null then
        select id into mine from guardians where school_id = lrn.school_id and user_id = auth.uid();
        if mine is null then
          update guardians set user_id = auth.uid(), joined_at = now() where id = matched.id;
        else
          insert into learner_guardians (learner_id, guardian_id, relationship)
          select lrn.id, mine, relationship from learner_guardians where learner_id = lrn.id and guardian_id = matched.id
          on conflict do nothing;
        end if;
        return jsonb_build_object('kind', 'parent', 'status', 'linked', 'name', lrn.first_name);
      end if;
    end if;

    -- Otherwise the teacher approves.
    insert into family_join_requests (learner_id, user_id, full_name, phone, relationship)
    values (lrn.id, auth.uid(), coalesce(me.full_name, 'Parent'), coalesce(my_phone, norm_phone(me.phone)), nullif(trim(p_relationship), ''))
    on conflict (learner_id, user_id) do update
      set relationship = excluded.relationship, status = 'pending', created_at = now(), decided_by = null, decided_at = null
      where family_join_requests.status <> 'approved';
    return jsonb_build_object('kind', 'parent', 'status', 'pending', 'name', lrn.first_name);
  end if;

  raise exception 'That code isn''t valid. Check it and try again.';
end $$;

-- ---------- Who is the signed-in user? (learner / parent home) ---------
create or replace function my_family_home() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'learner', (
      select jsonb_build_object(
        'name', l.first_name,
        'parentCode', (select code from learner_codes where learner_id = l.id),
        'parentJoined', is_parent_linked(l.id),
        'classes', coalesce((select jsonb_agg(c.name order by c.name) from class_enrolments e join classes c on c.id = e.class_id
                             where e.learner_id = l.id and e.left_on is null), '[]'::jsonb))
      from learners l where l.user_id = auth.uid()),
    'children', coalesce((
      select jsonb_agg(jsonb_build_object('name', l.first_name || ' ' || l.last_name) order by l.first_name)
      from learners l where is_parent_of(l.id)), '[]'::jsonb),
    'waiting', coalesce((
      select jsonb_agg(l.first_name) from family_join_requests r join learners l on l.id = r.learner_id
      where r.user_id = auth.uid() and r.status = 'pending'), '[]'::jsonb)
  );
$$;

-- ---------- Teacher view: removed learners -----------------------------
create or replace view class_removed_learners with (security_invoker = true) as
select e.class_id, l.id as learner_id, l.first_name, l.last_name, e.left_on
from class_enrolments e join learners l on l.id = e.learner_id
where e.removed_by is not null;
grant select on class_removed_learners to authenticated;

-- ---------- Permissions ------------------------------------------------
revoke all on function get_class_code(uuid)               from public;
revoke all on function reset_class_code(uuid)             from public;
revoke all on function set_class_joining(uuid, boolean)   from public;
revoke all on function restore_class_learner(uuid, uuid)  from public;
revoke all on function redeem_code(text, text)            from public;
revoke all on function my_family_home()                   from public;
grant execute on function get_class_code(uuid)              to authenticated;
grant execute on function reset_class_code(uuid)            to authenticated;
grant execute on function set_class_joining(uuid, boolean)  to authenticated;
grant execute on function restore_class_learner(uuid, uuid) to authenticated;
grant execute on function redeem_code(text, text)           to authenticated;
grant execute on function my_family_home()                  to authenticated;
