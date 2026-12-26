-- The edge function, not the browser, supplies the verified Auth user.
-- The ledger contains no IP, media, relay password, room name or signaling data.
create table sonora_private.turn_issues (
  issued_at timestamptz not null default clock_timestamp(),
  actor uuid not null
);
create index sonora_turn_at on sonora_private.turn_issues(issued_at);
create index sonora_turn_actor on sonora_private.turn_issues(actor,issued_at);
alter table sonora_private.turn_issues enable row level security;
revoke all on sonora_private.turn_issues from public, anon, authenticated;
grant usage on schema sonora_private to service_role;
grant select(host,host_tab,host_until,guest,guest_tab,guest_until,ticket,room)
  on sonora_private.calls to service_role;
grant select,insert on sonora_private.turn_issues to service_role;

-- One lock covers the count and the reservation, including simultaneous calls
-- to separate edge locations. Failed upstream requests also consume a slot.
create function public.sonora_reserve_turn(
  actor_id uuid, tab_id uuid, ticket_id uuid, room_id uuid
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  at_time timestamptz;
begin
  if actor_id is null or not exists (
    select 1 from sonora_private.calls c where c.ticket=ticket_id and c.room=room_id
      and c.guest is not null and c.host_until>clock_timestamp() and c.guest_until>clock_timestamp()
      and ((actor_id=c.host and tab_id=c.host_tab) or (actor_id=c.guest and tab_id=c.guest_tab))
  ) then return 'not_member'; end if;
  perform pg_advisory_xact_lock(252592,2);
  at_time := clock_timestamp();
  if (select count(*) from sonora_private.turn_issues where issued_at>at_time-interval '24 hours') >= 500
    or (select count(*) from sonora_private.turn_issues where issued_at>at_time-interval '10 minutes') >= 30
  then return 'quota'; end if;
  if (select count(*) from sonora_private.turn_issues
      where actor=actor_id and issued_at>at_time-interval '10 minutes') >= 5
  then return 'rate'; end if;
  insert into sonora_private.turn_issues(actor) values(actor_id);
  return 'reserved';
end $$;
revoke all on function public.sonora_reserve_turn(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.sonora_reserve_turn(uuid,uuid,uuid,uuid) to service_role;
select cron.schedule('sonora-purge-turn-issues','17 * * * *',
  $purge$delete from sonora_private.turn_issues where issued_at<now()-interval '24 hours'$purge$);
