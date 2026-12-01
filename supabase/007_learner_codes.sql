-- 007 Learner codes
-- One code per learner, shared by the parent and the learner.
--   * Teachers create codes for a class, print slips or share on WhatsApp,
--     and see who has joined.
--   * A parent enters the code and verifies their phone (SMS). If the phone
--     matches a guardian the school has on file for that learner, they are
--     linked at once. If not, the teacher gets a request to approve.
--   * A learner can only join once a parent has joined (POPIA: a parent or
--     guardian consents for a child).
-- Safe to run more than once.

-- ---------- Accounts on guardians and learners -------------------------
alter table guardians add column if not exists user_id   uuid references auth.users(id) on delete set null;
alter table guardians add column if not exists joined_at timestamptz;
create unique index if not exists guardians_school_user on guardians (school_id, user_id) where user_id is not null;

alter table learners add column if not exists user_id   uuid references auth.users(id) on delete set null;
alter table learners add column if not exists joined_at timestamptz;
create unique index if not exists learners_user on learners (user_id) where user_id is not null;

-- ---------- Codes ------------------------------------------------------
create table if not exists learner_codes (
  learner_id  uuid primary key references learners(id) on delete cascade,
  code        text not null unique,                 -- e.g. K7QM-4PXR
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table learner_codes enable row level security;

drop policy if exists see_learner_codes on learner_codes;
create policy see_learner_codes on learner_codes for select to authenticated
  using (can_see_learner(learner_id));
-- No insert/update policies: codes are only written by the functions below.

-- ---------- Join requests (phone didn't match the school's records) ----
create table if not exists family_join_requests (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  full_name    text not null,
  phone        text,
  relationship text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at   timestamptz not null default now(),
  decided_by   uuid references auth.users(id) on delete set null,
  decided_at   timestamptz,
  unique (learner_id, user_id)
);
alter table family_join_requests enable row level security;

drop policy if exists see_join_requests on family_join_requests;
create policy see_join_requests on family_join_requests for select to authenticated
  using (user_id = auth.uid() or can_see_learner(learner_id));

-- ---------- Helpers ----------------------------------------------------
-- South African numbers: 082 123 4567 / +27 82 123 4567 → 27821234567
create or replace function norm_phone(p text) returns text
language sql immutable as $$
  select case
    when d is null or d = '' then null
    when left(d, 1) = '0' and length(d) = 10 then '27' || substr(d, 2)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

-- 8 characters from an alphabet without look-alikes (no O/0, I/1, L).
-- Uses gen_random_uuid() as a strong random source (no extension needed).
create or replace function new_learner_code() returns text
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
    for i in 0..7 loop
      c := c || substr(alphabet, (get_byte(raw, i) % length(alphabet)) + 1, 1);
    end loop;
    c := left(c, 4) || '-' || right(c, 4);
    exit when not exists (select 1 from learner_codes where code = c);
  end loop;
  return c;
end $$;

-- ---------- Teacher: create codes for a class --------------------------
create or replace function create_class_codes(p_class_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  made int := 0;
begin
  if not teaches_class(p_class_id) then
    raise exception 'You are not a teacher of this class.';
  end if;
  for r in
    select e.learner_id from class_enrolments e
    where e.class_id = p_class_id and e.left_on is null
      and not exists (select 1 from learner_codes lc where lc.learner_id = e.learner_id)
  loop
    insert into learner_codes (learner_id, code, created_by) values (r.learner_id, new_learner_code(), auth.uid());
    made := made + 1;
  end loop;
  return made;
end $$;

-- ---------- Teacher: replace a lost or leaked code ---------------------
-- People already linked stay linked; only the old code stops working.
create or replace function reset_learner_code(p_learner_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  c text := new_learner_code();
begin
  if not can_see_learner(p_learner_id) then
    raise exception 'You do not teach this learner.';
  end if;
  insert into learner_codes (learner_id, code, created_by) values (p_learner_id, c, auth.uid())
  on conflict (learner_id) do update set code = excluded.code, created_by = excluded.created_by, created_at = now();
  return c;
end $$;

-- ---------- Teacher: approve or decline a parent's request -------------
create or replace function decide_join_request(p_request_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  req family_join_requests;
  school uuid;
  g uuid;
begin
  select * into req from family_join_requests where id = p_request_id;
  if req.id is null or not can_see_learner(req.learner_id) then
    raise exception 'Request not found.';
  end if;
  if req.status <> 'pending' then
    raise exception 'This request was already handled.';
  end if;

  if p_approve then
    select school_id into school from learners where id = req.learner_id;
    select id into g from guardians where school_id = school and user_id = req.user_id;
    if g is null then
      insert into guardians (school_id, full_name, phone, user_id, joined_at)
      values (school, req.full_name, req.phone, req.user_id, now())
      returning id into g;
    end if;
    insert into learner_guardians (learner_id, guardian_id, relationship)
    values (req.learner_id, g, req.relationship)
    on conflict (learner_id, guardian_id) do nothing;
  end if;

  update family_join_requests
  set status = case when p_approve then 'approved' else 'declined' end,
      decided_by = auth.uid(), decided_at = now()
  where id = p_request_id;
end $$;

-- ---------- Family: parent joins with a code (for the family app) ------
-- Returns 'linked' or 'pending'. The phone comes from the verified Supabase
-- phone login, never from what the parent types.
create or replace function join_as_parent(p_code text, p_full_name text, p_relationship text default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  lrn uuid;
  school uuid;
  my_phone text;
  matched guardians;
  mine uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;

  select lc.learner_id, l.school_id into lrn, school
  from learner_codes lc join learners l on l.id = lc.learner_id
  where lc.code = upper(trim(p_code)) and l.active;
  if lrn is null then raise exception 'That code is not valid. Check it with the teacher.'; end if;

  select norm_phone(u.phone) into my_phone from auth.users u
  where u.id = auth.uid() and u.phone_confirmed_at is not null;
  if my_phone is null then raise exception 'Verify your phone number first.'; end if;

  -- Already linked?
  if exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
             where lg.learner_id = lrn and g.user_id = auth.uid()) then
    return 'linked';
  end if;

  -- A guardian the school has on file for this learner, with this phone.
  select g.* into matched from learner_guardians lg join guardians g on g.id = lg.guardian_id
  where lg.learner_id = lrn and norm_phone(g.phone) = my_phone
  order by g.user_id nulls first limit 1;

  if matched.id is not null and (matched.user_id is null or matched.user_id = auth.uid()) then
    select id into mine from guardians where school_id = school and user_id = auth.uid();
    if mine is null then
      update guardians set user_id = auth.uid(), joined_at = now() where id = matched.id;
    else
      -- Same parent, second child: reuse their guardian record.
      insert into learner_guardians (learner_id, guardian_id, relationship)
      select lrn, mine, lg.relationship from learner_guardians lg
      where lg.learner_id = lrn and lg.guardian_id = matched.id
      on conflict (learner_id, guardian_id) do nothing;
    end if;
    return 'linked';
  end if;

  -- No match: ask the teacher.
  insert into family_join_requests (learner_id, user_id, full_name, phone, relationship)
  values (lrn, auth.uid(), trim(p_full_name), my_phone, p_relationship)
  on conflict (learner_id, user_id) do update
    set full_name = excluded.full_name, relationship = excluded.relationship,
        status = 'pending', created_at = now(), decided_by = null, decided_at = null
    where family_join_requests.status <> 'approved';
  return 'pending';
end $$;

-- ---------- Family: learner joins with the same code -------------------
create or replace function join_as_learner(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  lrn uuid;
  owner uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;

  select lc.learner_id, l.user_id into lrn, owner
  from learner_codes lc join learners l on l.id = lc.learner_id
  where lc.code = upper(trim(p_code)) and l.active;
  if lrn is null then raise exception 'That code is not valid. Check it with your teacher.'; end if;
  if owner = auth.uid() then return; end if;
  if owner is not null then raise exception 'Someone has already joined with this code. Ask your teacher for help.'; end if;

  if not exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id
                 where lg.learner_id = lrn and g.user_id is not null) then
    raise exception 'A parent or guardian needs to join first, using this same code.';
  end if;

  update learners set user_id = auth.uid(), joined_at = now() where id = lrn;
end $$;

-- ---------- Teacher view: who has joined -------------------------------
create or replace view learner_family_status with (security_invoker = true) as
select l.id as learner_id,
       lc.code,
       (select count(*) from learner_guardians lg join guardians g on g.id = lg.guardian_id
         where lg.learner_id = l.id and g.user_id is not null)::int as parents_joined,
       (l.user_id is not null) as learner_joined,
       l.joined_at as learner_joined_at,
       (select count(*) from family_join_requests r
         where r.learner_id = l.id and r.status = 'pending')::int as pending_requests
from learners l
left join learner_codes lc on lc.learner_id = l.id;

-- ---------- Permissions ------------------------------------------------
revoke all on function create_class_codes(uuid)                from public;
revoke all on function reset_learner_code(uuid)                from public;
revoke all on function decide_join_request(uuid, boolean)      from public;
revoke all on function join_as_parent(text, text, text)        from public;
revoke all on function join_as_learner(text)                   from public;
revoke all on function new_learner_code()                      from public;
grant execute on function create_class_codes(uuid)             to authenticated;
grant execute on function reset_learner_code(uuid)             to authenticated;
grant execute on function decide_join_request(uuid, boolean)   to authenticated;
grant execute on function join_as_parent(text, text, text)     to authenticated;
grant execute on function join_as_learner(text)                to authenticated;
grant select on learner_codes, family_join_requests, learner_family_status to authenticated;
