-- A World Echoes room has a shorter lifetime than its translation pledge.
-- The host tab identifier and its lease are private. Only publish the closed bit.
alter table public.sonora_shares add column room_closed boolean not null default false;
alter table sonora_private.sponsors add column room_tab uuid, add column room_until timestamptz;
-- New hosts enter on activation. Existing shares retain their original deadline
-- unless their owner actually opens a room with the updated client.
alter table sonora_private.sponsors alter column room_until set default (now() + interval '90 seconds');

-- Lock the same parent row as sonora_echo_action before testing the deadline.
-- A stale cron scan must not cancel a heartbeat which committed in the meantime.
create function sonora_private.close_echo_room(target uuid, overdue_only boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform from public.sonora_shares where id=target and not room_closed for update;
  if not found then return; end if;
  if overdue_only and not exists (
    select from sonora_private.sponsors where share_id=target and room_until<=clock_timestamp()
  ) then return; end if;
  update public.sonora_shares set room_closed=true,voices=0 where id=target;
  update sonora_private.sponsors set room_tab=null,room_until=null where share_id=target;
  -- The audio rows cascade. Keep the ledger and grant for metering translations.
  delete from public.sonora_echoes where share_id=target;
end $$;
revoke all on function sonora_private.close_echo_room(uuid,boolean) from public,anon,authenticated,service_role;

create function sonora_private.echo_room(operation text, instance uuid, target uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  tab_id uuid;
  lease timestamptz;
  cutoff timestamptz;
  t timestamptz;
begin
  if caller is null or instance is null or target is null or operation is null
     or operation not in ('enter','pulse','leave') then raise insufficient_privilege; end if;
  select s.ends_at into cutoff from public.sonora_shares s
    join sonora_private.sponsors p on p.share_id=s.id
    where s.id=target and not s.stopped and not s.room_closed and p.actor=caller
    for update of s;
  if not found then return 'closed'; end if;
  select p.room_tab,p.room_until into tab_id,lease from sonora_private.sponsors p
    where p.share_id=target and p.actor=caller;
  if not found then return 'closed'; end if;
  t:=clock_timestamp();
  if cutoff<=t or lease<=t then
    perform sonora_private.close_echo_room(target,false);
    return 'closed';
  end if;
  if tab_id is not null and tab_id<>instance then return 'busy'; end if;
  if operation='leave' then
    perform sonora_private.close_echo_room(target,false);
    return 'closed';
  end if;
  if operation='pulse' and tab_id is null then return 'closed'; end if;
  update sonora_private.sponsors set room_tab=instance,
    room_until=least(cutoff,t+interval '90 seconds') where share_id=target;
  return 'open';
end $$;
revoke all on function sonora_private.echo_room(text,uuid,uuid) from public,anon,service_role;
grant execute on function sonora_private.echo_room(text,uuid,uuid) to authenticated;

create function public.sonora_echo_room(operation text, instance uuid, target uuid)
returns text language sql security invoker set search_path = '' as $$
  select sonora_private.echo_room(operation,instance,target)
$$;
revoke all on function public.sonora_echo_room(text,uuid,uuid) from public,anon,service_role;
grant execute on function public.sonora_echo_room(text,uuid,uuid) to authenticated;

-- Check both reservation and delivery. A late transcription must never recreate
-- a deleted message. Ordinary translations do not pass through these triggers.
create function sonora_private.require_open_echo_room()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select from public.sonora_shares s join sonora_private.sponsors p on p.share_id=s.id
    where s.id=new.share_id and not s.room_closed and not s.stopped
      and s.ends_at>clock_timestamp() and (p.room_until is null or p.room_until>clock_timestamp())
  ) then raise exception 'expired'; end if;
  return new;
end $$;
revoke all on function sonora_private.require_open_echo_room() from public,anon,authenticated;
create trigger check_echo_reservation before insert on sonora_private.echo_jobs
  for each row when (new.echo) execute function sonora_private.require_open_echo_room();
create trigger check_echo_delivery before insert on public.sonora_echoes
  for each row execute function sonora_private.require_open_echo_room();

select cron.schedule('sonora-close-echo-rooms','* * * * *',$sweep$
  select sonora_private.close_echo_room(share_id,true)
    from sonora_private.sponsors where room_until<=now();
$sweep$);
