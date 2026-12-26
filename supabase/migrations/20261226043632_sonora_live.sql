-- The lobby contains a disposable ticket. Membership and signaling topics never enter it.
create table sonora_private.calls (
  ticket uuid primary key default gen_random_uuid(),
  room uuid not null unique default gen_random_uuid(),
  board smallint not null check (board between 0 and 9),
  title text not null check (length(title) between 1 and 48 and title !~ '[[:cntrl:]]'),
  sample text,
  host uuid not null unique references auth.users(id) on delete cascade,
  host_tab uuid not null,
  host_until timestamptz not null,
  guest uuid unique references auth.users(id) on delete cascade,
  guest_tab uuid,
  guest_until timestamptz,
  check (guest is distinct from host)
);
alter table sonora_private.calls enable row level security;
revoke all on sonora_private.calls from public, anon, authenticated;

create table public.sonora_offers (
  key uuid primary key references sonora_private.calls(ticket) on delete cascade,
  board smallint not null,
  title text not null,
  sample text unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.sonora_offers enable row level security;
revoke all on public.sonora_offers from public, anon, authenticated;
grant select on public.sonora_offers to anon, authenticated;
create policy read_open_offers on public.sonora_offers for select to anon, authenticated
  using (expires_at > now());
alter publication supabase_realtime add table public.sonora_offers;

-- Only match/create operations are serialized. The row lock on a ticket admits one guest.
create function sonora_private.live_action(
  operation text, instance uuid, target uuid, section smallint, label text, example text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  c sonora_private.calls%rowtype;
  deadline timestamptz := now() + interval '90 seconds';
begin
  if actor is null or instance is null then raise insufficient_privilege; end if;
  if operation in ('create','join') then
    perform pg_advisory_xact_lock(252592, 1);
    delete from sonora_private.calls where host_until<=now() or guest_until<=now();
    if exists(select from sonora_private.calls where host=actor or guest=actor) then
      return jsonb_build_object('type','busy');
    end if;
    if operation='create' then
      if label is null or section is null or section not between 0 and 9
        or length(trim(label)) not between 1 and 48 or label ~ '[[:cntrl:]]'
        or (example is not null and example !~ ('^b'||section||'-[0-9]{1,4}$'))
      then return jsonb_build_object('type','invalid'); end if;
      select * into c from sonora_private.calls where sample=example and guest is null for update;
      if not found then
        insert into sonora_private.calls(board,title,sample,host,host_tab,host_until)
          values(section,trim(label),example,actor,instance,deadline) returning * into c;
        insert into public.sonora_offers(key,board,title,sample,expires_at)
          values(c.ticket,c.board,c.title,c.sample,deadline);
      end if;
    else
      select * into c from sonora_private.calls where ticket=target and guest is null for update;
      if not found then return jsonb_build_object('type','gone'); end if;
    end if;
    if c.host<>actor then
      update sonora_private.calls set guest=actor, guest_tab=instance, guest_until=deadline
        where ticket=c.ticket and guest is null returning * into strict c;
      delete from public.sonora_offers where key=c.ticket;
    end if;
  elsif operation in ('cancel','pulse') then
    select * into c from sonora_private.calls where ticket=target
      and ((host=actor and host_tab=instance) or (guest=actor and guest_tab=instance)) for update;
    if not found then return jsonb_build_object('type','gone'); end if;
    if operation='cancel' or c.host_until<=now() or c.guest_until<=now() then
      delete from sonora_private.calls where ticket=c.ticket;
      return jsonb_build_object('type','gone');
    end if;
    if c.host=actor then
      update sonora_private.calls set host_until=deadline where ticket=c.ticket;
      if c.guest is null then
        update public.sonora_offers set expires_at=deadline where key=c.ticket;
      end if;
    else
      update sonora_private.calls set guest_until=deadline where ticket=c.ticket;
    end if;
  else
    return jsonb_build_object('type','invalid');
  end if;
  return jsonb_build_object('type',case when c.guest is null then 'waiting' else 'matched' end,
    'guest',actor=c.guest,'entry',jsonb_strip_nulls(jsonb_build_object(
      'key',c.ticket,'title',c.title,'board',c.board,'sample',c.sample,
      'subject',case when c.guest is not null then 'sonora-call:'||c.room end)));
end $$;
revoke all on function sonora_private.live_action(text,uuid,uuid,smallint,text,text) from public, anon;
grant usage on schema sonora_private to authenticated;
grant execute on function sonora_private.live_action(text,uuid,uuid,smallint,text,text) to authenticated;

create function public.sonora_live(
  operation text, instance uuid, target uuid default null, section smallint default null,
  label text default null, example text default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select sonora_private.live_action(operation,instance,target,section,label,example)
$$;
revoke all on function public.sonora_live(text,uuid,uuid,smallint,text,text) from public, anon;
grant execute on function public.sonora_live(text,uuid,uuid,smallint,text,text) to authenticated;

create function sonora_private.is_member(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists(
    select from sonora_private.calls where topic='sonora-call:'||room
      and host_until>now() and guest_until>now() and auth.uid() in (host,guest))
$$;
revoke all on function sonora_private.is_member(text) from public, anon;
grant execute on function sonora_private.is_member(text) to authenticated;
create policy receive_call_signals on realtime.messages for select to authenticated
  using (extension='broadcast' and (select sonora_private.is_member(realtime.topic())));
create policy send_call_signals on realtime.messages for insert to authenticated
  with check (extension='broadcast' and (select sonora_private.is_member(realtime.topic())));
-- Read-only, non-personalized channel for Postgres changes. No visitor may broadcast to the lobby.
create policy watch_topics on realtime.messages for select to anon,authenticated
  using ((select realtime.topic())='sonora-forum' and extension='broadcast');

-- Closed tabs can disappear before their final request reaches Supabase.
create extension if not exists pg_cron;
select cron.schedule('sonora-remove-expired-rooms','*/5 * * * *',
  $cleanup$delete from sonora_private.calls where host_until<=now() or guest_until<=now()$cleanup$);
