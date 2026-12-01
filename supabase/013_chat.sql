-- 013 Chat
-- Who can chat (all within one school):
--   teacher ↔ teacher       any approved staff at the same school
--   teacher ↔ parent        parents of learners the teacher teaches
--   teacher ↔ learner       learners the teacher teaches (1:1 is kept on record,
--                           and the learner's joined parent can read it)
--   learner ↔ learner       classmates (sharing a current class), with block and report
--   class group chats       the class's teachers and learners; teachers can remove messages
-- Text and photos. Messages are never deleted; a teacher can hide a message
-- in a class group ("removed by teacher"), but the school can still review it.
-- All reading and sending goes through the functions below, so the rules live
-- in one place. Needs 007 and 009. Safe to run more than once.

create table if not exists conversations (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references schools(id) on delete cascade,
  kind             text not null check (kind in ('direct', 'class')),
  class_id         uuid unique references classes(id) on delete cascade,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz,
  check ((kind = 'class') = (class_id is not null))
);

create table if not exists conversation_members (
  conversation_id  uuid not null references conversations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  member_kind      text not null check (member_kind in ('teacher', 'learner', 'parent')),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user on conversation_members (user_id);

create table if not exists messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations(id) on delete cascade,
  sender_id        uuid not null references auth.users(id) on delete cascade,
  body             text check (length(body) <= 4000),
  image_path       text,
  created_at       timestamptz not null default now(),
  removed_at       timestamptz,
  removed_by       uuid references auth.users(id) on delete set null,
  check (coalesce(length(trim(body)), 0) > 0 or image_path is not null)
);
create index if not exists messages_conversation on messages (conversation_id, created_at);

create table if not exists conversation_reads (
  conversation_id  uuid not null references conversations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  last_read_at     timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists message_reports (
  id               uuid primary key default gen_random_uuid(),
  message_id       uuid references messages(id) on delete cascade,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  reporter_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason           text,
  status           text not null default 'open' check (status in ('open', 'reviewed')),
  created_at       timestamptz not null default now()
);

create table if not exists user_blocks (
  blocker_id  uuid not null references auth.users(id) on delete cascade,
  blocked_id  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

-- Locked down: no direct table access except school admins reviewing reports.
alter table conversations enable row level security;
alter table conversation_members enable row level security;
alter table messages enable row level security;
alter table conversation_reads enable row level security;
alter table message_reports enable row level security;
alter table user_blocks enable row level security;

create or replace function conversation_school(p_conv uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from conversations where id = p_conv;
$$;
create or replace function conversation_reported(p_conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from message_reports where conversation_id = p_conv);
$$;

drop policy if exists admin_reports on message_reports;
create policy admin_reports on message_reports for select to authenticated
  using (is_school_admin(conversation_school(conversation_id)));
drop policy if exists admin_messages on messages;
create policy admin_messages on messages for select to authenticated
  using (conversation_reported(conversation_id) and is_school_admin(conversation_school(conversation_id)));
grant select on messages, message_reports to authenticated;

-- ---------- Who is who --------------------------------------------------
create or replace function chat_kind(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from school_members where user_id = p_user and status = 'approved') then 'teacher'
    when exists (select 1 from learners where user_id = p_user) then 'learner'
    when exists (select 1 from guardians where user_id = p_user) then 'parent'
  end;
$$;

create or replace function chat_school(p_user uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select school_id from school_members where user_id = p_user and status = 'approved' limit 1),
    (select school_id from learners where user_id = p_user),
    (select school_id from guardians where user_id = p_user limit 1));
$$;

create or replace function chat_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select trim(coalesce(preferred_name, first_name) || ' ' || coalesce(nullif(last_name, '-'), '')) from learners where user_id = p_user),
    (select nullif(trim(full_name), '') from profiles where id = p_user),
    'Someone');
$$;

-- Teacher teaches this learner account?
create or replace function teaches_learner_user(p_teacher uuid, p_learner_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from learners l join class_enrolments e on e.learner_id = l.id and e.left_on is null
                 join class_teachers ct on ct.class_id = e.class_id
                 where l.user_id = p_learner_user and ct.teacher_id = p_teacher);
$$;

-- Teacher teaches a child of this parent?
create or replace function teaches_child_of(p_teacher uuid, p_parent uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardians g join learner_guardians lg on lg.guardian_id = g.id
                 join class_enrolments e on e.learner_id = lg.learner_id and e.left_on is null
                 join class_teachers ct on ct.class_id = e.class_id
                 where g.user_id = p_parent and ct.teacher_id = p_teacher);
$$;

create or replace function are_classmates(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from learners la join class_enrolments ea on ea.learner_id = la.id and ea.left_on is null
                 join class_enrolments eb on eb.class_id = ea.class_id and eb.left_on is null
                 join learners lb on lb.id = eb.learner_id
                 where la.user_id = p_a and lb.user_id = p_b);
$$;

-- May these two people chat 1:1?
create or replace function may_chat(p_a uuid, p_b uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  ka text := chat_kind(p_a);
  kb text := chat_kind(p_b);
begin
  if p_a = p_b or ka is null or kb is null then return false; end if;
  if chat_school(p_a) is distinct from chat_school(p_b) then return false; end if;
  if ka = 'teacher' and kb = 'teacher' then return true; end if;
  if ka = 'teacher' and kb = 'learner' then return teaches_learner_user(p_a, p_b); end if;
  if ka = 'learner' and kb = 'teacher' then return teaches_learner_user(p_b, p_a); end if;
  if ka = 'teacher' and kb = 'parent' then return teaches_child_of(p_a, p_b); end if;
  if ka = 'parent' and kb = 'teacher' then return teaches_child_of(p_b, p_a); end if;
  if ka = 'learner' and kb = 'learner' then return are_classmates(p_a, p_b); end if;
  return false;
end $$;

create or replace function can_read_conversation(p_conv uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conv and (
      (c.kind = 'class' and (exists (select 1 from class_teachers ct where ct.class_id = c.class_id and ct.teacher_id = p_user)
                             or exists (select 1 from class_enrolments e join learners l on l.id = e.learner_id
                                        where e.class_id = c.class_id and e.left_on is null and l.user_id = p_user)))
      or (c.kind = 'direct' and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = p_user))
      -- A joined parent can read their child's 1:1 chats with teachers.
      or (c.kind = 'direct'
          and exists (select 1 from conversation_members t where t.conversation_id = c.id and t.member_kind = 'teacher')
          and exists (select 1 from conversation_members m join learners l on l.user_id = m.user_id
                      join learner_guardians lg on lg.learner_id = l.id join guardians g on g.id = lg.guardian_id
                      where m.conversation_id = c.id and m.member_kind = 'learner' and g.user_id = p_user))));
$$;

create or replace function can_post_conversation(p_conv uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conv and (
      (c.kind = 'class' and (exists (select 1 from class_teachers ct where ct.class_id = c.class_id and ct.teacher_id = p_user)
                             or exists (select 1 from class_enrolments e join learners l on l.id = e.learner_id
                                        where e.class_id = c.class_id and e.left_on is null and l.user_id = p_user)))
      or (c.kind = 'direct'
          and exists (select 1 from conversation_members m where m.conversation_id = c.id and m.user_id = p_user)
          -- still allowed to chat (e.g. learner not moved out of the class), and not blocked
          and not exists (select 1 from conversation_members o where o.conversation_id = c.id and o.user_id <> p_user
                          and (not may_chat(p_user, o.user_id)
                               or exists (select 1 from user_blocks b where (b.blocker_id = o.user_id and b.blocked_id = p_user)
                                                                       or (b.blocker_id = p_user and b.blocked_id = o.user_id)))))));
$$;

-- ---------- Starting chats ---------------------------------------------
create or replace function start_direct_chat(p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  conv uuid;
begin
  if not may_chat(auth.uid(), p_user) then raise exception 'You can''t start a chat with this person.'; end if;
  select m1.conversation_id into conv
  from conversation_members m1 join conversation_members m2 on m2.conversation_id = m1.conversation_id
  join conversations c on c.id = m1.conversation_id and c.kind = 'direct'
  where m1.user_id = auth.uid() and m2.user_id = p_user
  limit 1;
  if conv is not null then return conv; end if;

  insert into conversations (school_id, kind, created_by) values (chat_school(auth.uid()), 'direct', auth.uid()) returning id into conv;
  insert into conversation_members (conversation_id, user_id, member_kind) values
    (conv, auth.uid(), chat_kind(auth.uid())), (conv, p_user, chat_kind(p_user));
  return conv;
end $$;

create or replace function open_class_chat(p_class uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  conv uuid;
begin
  if not (teaches_class(p_class) or learner_in_class(p_class)) then raise exception 'You are not in this class.'; end if;
  select id into conv from conversations where class_id = p_class;
  if conv is null then
    insert into conversations (school_id, kind, class_id, created_by)
    select school_id, 'class', id, auth.uid() from classes where id = p_class
    on conflict (class_id) do nothing
    returning id into conv;
    if conv is null then select id into conv from conversations where class_id = p_class; end if;
  end if;
  return conv;
end $$;

-- ---------- Reading and sending ----------------------------------------
create or replace function send_message(p_conv uuid, p_body text, p_image_path text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mid uuid;
begin
  if not can_post_conversation(p_conv) then raise exception 'You can''t send messages in this chat.'; end if;
  if coalesce(length(trim(p_body)), 0) = 0 and p_image_path is null then raise exception 'Write a message.'; end if;
  if p_image_path is not null and split_part(p_image_path, '/', 1) <> p_conv::text then raise exception 'Invalid photo.'; end if;
  insert into messages (conversation_id, sender_id, body, image_path)
  values (p_conv, auth.uid(), nullif(trim(p_body), ''), p_image_path) returning id into mid;
  update conversations set last_message_at = now() where id = p_conv;
  insert into conversation_reads (conversation_id, user_id, last_read_at) values (p_conv, auth.uid(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
  return mid;
end $$;

-- Messages after p_after (null = the latest 60). Removed messages show only to teachers of the class.
create or replace function chat_messages(p_conv uuid, p_after timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  is_mod boolean;
  res jsonb;
begin
  if not can_read_conversation(p_conv) then raise exception 'Not allowed.'; end if;
  select (c.kind = 'class' and teaches_class(c.class_id)) into is_mod from conversations c where c.id = p_conv;

  select coalesce(jsonb_agg(x order by x->>'createdAt'), '[]') into res from (
    select jsonb_build_object(
      'id', m.id, 'senderId', m.sender_id, 'senderName', chat_name(m.sender_id), 'senderKind', chat_kind(m.sender_id),
      'mine', m.sender_id = auth.uid(),
      'body', case when m.removed_at is null or is_mod then m.body end,
      'imagePath', case when m.removed_at is null or is_mod then m.image_path end,
      'removed', m.removed_at is not null,
      'createdAt', m.created_at) as x
    from messages m
    where m.conversation_id = p_conv and (p_after is null or m.created_at > p_after)
    order by m.created_at desc
    limit case when p_after is null then 60 else 500 end) t;

  if can_post_conversation(p_conv) or exists (select 1 from conversation_members where conversation_id = p_conv and user_id = auth.uid()) or can_read_conversation(p_conv) then
    insert into conversation_reads (conversation_id, user_id, last_read_at) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
  end if;
  return res;
end $$;

-- One chat's header: title, who's in it, and what the user may do.
create or replace function chat_info(p_conv uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c conversations;
  other uuid;
begin
  if not can_read_conversation(p_conv) then raise exception 'Not allowed.'; end if;
  select * into c from conversations where id = p_conv;
  select user_id into other from conversation_members where conversation_id = p_conv and user_id <> auth.uid() limit 1;
  return jsonb_build_object(
    'id', c.id, 'kind', c.kind,
    'title', case when c.kind = 'class' then (select name from classes where id = c.class_id)
                  when exists (select 1 from conversation_members where conversation_id = c.id and user_id = auth.uid()) then chat_name(other)
                  else (select string_agg(chat_name(user_id), ' ↔ ' order by member_kind desc) from conversation_members where conversation_id = c.id) end,
    'otherId', other, 'otherKind', chat_kind(other),
    'canPost', can_post_conversation(p_conv),
    'isModerator', c.kind = 'class' and teaches_class(c.class_id),
    'myKind', chat_kind(auth.uid()),
    'readOnly', not exists (select 1 from conversation_members where conversation_id = c.id and user_id = auth.uid()) and c.kind = 'direct',
    'teacherLearner', c.kind = 'direct' and exists (select 1 from conversation_members where conversation_id = c.id and member_kind = 'teacher')
                      and exists (select 1 from conversation_members where conversation_id = c.id and member_kind = 'learner'),
    'blocked', other is not null and exists (select 1 from user_blocks where blocker_id = auth.uid() and blocked_id = other));
end $$;

-- All chats the user can read, newest first, with unread counts.
create or replace function my_chats() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.* from conversations c
    where c.last_message_at is not null and can_read_conversation(c.id)
      and (c.kind = 'class' or exists (select 1 from conversation_members m where m.conversation_id = c.id)))
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'kind', c.kind,
    'title', case when c.kind = 'class' then (select name from classes where id = c.class_id)
                  when exists (select 1 from conversation_members where conversation_id = c.id and user_id = auth.uid())
                    then (select chat_name(user_id) from conversation_members where conversation_id = c.id and user_id <> auth.uid() limit 1)
                  else (select string_agg(chat_name(user_id), ' ↔ ' order by member_kind desc) from conversation_members where conversation_id = c.id) end,
    'otherKind', (select chat_kind(user_id) from conversation_members where conversation_id = c.id and user_id <> auth.uid() limit 1),
    'readOnly', c.kind = 'direct' and not exists (select 1 from conversation_members where conversation_id = c.id and user_id = auth.uid()),
    'lastAt', c.last_message_at,
    'last', (select case when m.removed_at is not null then 'Message removed'
                         else coalesce(case when m.sender_id = auth.uid() then 'You: ' else '' end || coalesce(m.body, '📷 Photo'), '') end
             from messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    'unread', (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> auth.uid()
               and m.created_at > coalesce((select last_read_at from conversation_reads r where r.conversation_id = c.id and r.user_id = auth.uid()), '-infinity'::timestamptz)))
    order by c.last_message_at desc), '[]')
  from mine c;
$$;

-- People and class groups the user can start a chat with.
create or replace function chat_contacts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k text := chat_kind(me);
  sch uuid := chat_school(me);
begin
  return jsonb_build_object(
    'myKind', k,
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name) from classes c
                         where exists (select 1 from class_teachers ct where ct.class_id = c.id and ct.teacher_id = me)
                            or exists (select 1 from class_enrolments e join learners l on l.id = e.learner_id
                                       where e.class_id = c.id and e.left_on is null and l.user_id = me)), '[]'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.uid, 'name', chat_name(p.uid), 'kind', chat_kind(p.uid), 'note', p.note) order by chat_kind(p.uid), chat_name(p.uid))
      from (
        -- staff at my school
        select distinct sm.user_id as uid, null::text as note from school_members sm
        where k = 'teacher' and sm.school_id = sch and sm.status = 'approved' and sm.user_id <> me
        union
        -- my teachers (for learners and parents)
        select distinct ct.teacher_id, string_agg(distinct c.name, ', ') from class_teachers ct join classes c on c.id = ct.class_id
        join class_enrolments e on e.class_id = c.id and e.left_on is null join learners l on l.id = e.learner_id
        where (k = 'learner' and l.user_id = me)
           or (k = 'parent' and exists (select 1 from learner_guardians lg join guardians g on g.id = lg.guardian_id where lg.learner_id = l.id and g.user_id = me))
        group by ct.teacher_id
        union
        -- learners I teach (with accounts)
        select distinct l.user_id, string_agg(distinct c.name, ', ') from class_teachers ct join classes c on c.id = ct.class_id
        join class_enrolments e on e.class_id = c.id and e.left_on is null join learners l on l.id = e.learner_id
        where k = 'teacher' and ct.teacher_id = me and l.user_id is not null
        group by l.user_id
        union
        -- parents of learners I teach
        select distinct g.user_id, 'Parent of ' || string_agg(distinct coalesce(l.preferred_name, l.first_name), ', ') from class_teachers ct
        join class_enrolments e on e.class_id = ct.class_id and e.left_on is null join learners l on l.id = e.learner_id
        join learner_guardians lg on lg.learner_id = l.id join guardians g on g.id = lg.guardian_id
        where k = 'teacher' and ct.teacher_id = me and g.user_id is not null
        group by g.user_id
        union
        -- my classmates
        select distinct lb.user_id, null from learners la join class_enrolments ea on ea.learner_id = la.id and ea.left_on is null
        join class_enrolments eb on eb.class_id = ea.class_id and eb.left_on is null join learners lb on lb.id = eb.learner_id
        where k = 'learner' and la.user_id = me and lb.user_id is not null and lb.user_id <> me
      ) p
      where p.uid is not null and not exists (select 1 from user_blocks b where b.blocker_id = me and b.blocked_id = p.uid)), '[]'));
end $$;

-- ---------- Safety ------------------------------------------------------
create or replace function report_message(p_message uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  conv uuid;
begin
  select conversation_id into conv from messages where id = p_message;
  if conv is null or not can_read_conversation(conv) then raise exception 'Not allowed.'; end if;
  insert into message_reports (message_id, conversation_id, reporter_id, reason) values (p_message, conv, auth.uid(), nullif(trim(p_reason), ''));
end $$;

create or replace function remove_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c conversations;
begin
  select cv.* into c from messages m join conversations cv on cv.id = m.conversation_id where m.id = p_message;
  if c.id is null or not (c.kind = 'class' and teaches_class(c.class_id)) then raise exception 'Only the class teacher can remove messages here.'; end if;
  update messages set removed_at = now(), removed_by = auth.uid() where id = p_message;
end $$;

create or replace function set_block(p_user uuid, p_block boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_block then
    if chat_kind(p_user) = 'teacher' then raise exception 'Teachers can''t be blocked. Report the message instead.'; end if;
    insert into user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  else
    delete from user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
  end if;
end $$;

create or replace function chat_unread_total() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum((x->>'unread')::int), 0)::int from jsonb_array_elements(my_chats()) x where not (x->>'readOnly')::boolean;
$$;

-- ---------- Photos ------------------------------------------------------
insert into storage.buckets (id, name, public) values ('chat-images', 'chat-images', false) on conflict (id) do nothing;
drop policy if exists chat_images_read on storage.objects;
create policy chat_images_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-images' and can_read_conversation(((storage.foldername(name))[1])::uuid));
drop policy if exists chat_images_upload on storage.objects;
create policy chat_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-images' and can_post_conversation(((storage.foldername(name))[1])::uuid));

-- ---------- Permissions ------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['start_direct_chat(uuid)', 'open_class_chat(uuid)', 'send_message(uuid, text, text)', 'chat_messages(uuid, timestamptz)',
                           'chat_info(uuid)', 'my_chats()', 'chat_contacts()', 'report_message(uuid, text)', 'remove_message(uuid)',
                           'set_block(uuid, boolean)', 'chat_unread_total()'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
