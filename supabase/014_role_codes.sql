-- 014 Choosing "learner / parent / teacher" at sign-up
-- The role someone picks only changes the wording of the screens. Access still
-- comes from the code they enter. redeem_code now also takes what kind of code
-- the person expects, so a learner who types a parent code gets a clear message.
-- Needs 009. Safe to run more than once.

do $$
begin
  if exists (select 1 from pg_proc where proname = 'redeem_code' and pg_get_function_identity_arguments(oid) = 'p_code text, p_relationship text')
     and not exists (select 1 from pg_proc where proname = 'redeem_code_inner') then
    alter function redeem_code(text, text) rename to redeem_code_inner;
  end if;
end $$;
revoke all on function redeem_code_inner(text, text) from public, authenticated;

-- 'school' | 'class' | 'parent' | null
create or replace function code_kind(p_code text) returns text
language sql stable security definer set search_path = public as $$
  with c as (select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g')) as v)
  select case
    when exists (select 1 from school_invites s, c where upper(replace(s.code, '-', '')) = c.v and (s.expires_at is null or s.expires_at > now())) then 'school'
    when exists (select 1 from classes k, c where k.join_code = c.v) then 'class'
    when exists (select 1 from learner_codes l, c where replace(l.code, '-', '') = c.v) then 'parent'
  end;
$$;

-- p_expect: 'learner' | 'parent' | 'teacher' | null (null = accept any code)
create or replace function redeem_code(p_code text, p_relationship text default null, p_expect text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k text := code_kind(p_code);
begin
  if coalesce(trim(p_code), '') = '' then raise exception 'Enter a code.'; end if;
  if k is null then raise exception 'That code isn''t valid. Check it and try again.'; end if;
  if p_expect = 'learner' and k <> 'class' then
    raise exception '%', case k when 'parent' then 'That is a parent code. Give it to your parent. To join a class, enter the class code from your teacher.'
                               else 'That is a school staff code. Learners enter the class code from their teacher.' end;
  elsif p_expect = 'parent' and k <> 'parent' then
    raise exception '%', case k when 'class' then 'That is a class code for learners. Ask your child for their parent code: it is on the Me tab in their app.'
                               else 'That is a school staff code. Parents enter the parent code from their child''s app.' end;
  elsif p_expect = 'teacher' and k <> 'school' then
    raise exception 'That is a % code. Teachers enter the invite code from their school administrator.', case k when 'class' then 'class' else 'parent' end;
  end if;
  return redeem_code_inner(p_code, p_relationship);
end $$;
revoke all on function redeem_code(text, text, text) from public;
grant execute on function redeem_code(text, text, text) to authenticated;
