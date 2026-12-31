-- A share has two independent limits: total input and a non-renewable grant.
-- The longer ends_at window only keeps existing World Echoes available to replay.
alter table public.sonora_shares
  drop constraint sonora_shares_allowance_check,
  add constraint sonora_shares_allowance_check check (allowance in (600000,1800000,3600000,7200000)),
  add constraint sonora_shares_single_grant check (authorized_until<=created_at+interval '2 hours');

create or replace function public.sonora_echo_action(op text, actor_id uuid, sid uuid, args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  s public.sonora_shares;
  donor sonora_private.sponsors;
  job sonora_private.echo_jobs;
  t timestamptz:=clock_timestamp();
  duration integer;
  is_echo boolean:=(op='thank');
  until_time timestamptz;
  ttl timestamptz;
begin
  if actor_id is null then raise exception 'auth'; end if;
  if op='mine' then
    return jsonb_build_object('shares',coalesce((
      select jsonb_agg(to_jsonb(a) || jsonb_build_object(
        'settled', (a.stopped or a.authorized_until<=t or a.spent>=a.allowance) and not exists(
          select 1 from sonora_private.echo_jobs q where q.share_id=a.id and q.status='pending'
        )
      ) order by a.created_at desc) from public.sonora_shares a
      join sonora_private.sponsors p on p.share_id=a.id
      where p.actor=actor_id and p.opened>t-interval '24 hours'
    ),'[]'::jsonb),'sent',coalesce((
      select jsonb_agg(j.share_id) from sonora_private.echo_jobs j where j.actor=actor_id
        and j.echo and j.status='done' and j.started>t-interval '24 hours'
    ),'[]'::jsonb));
  end if;
  if sid is null then raise exception 'input'; end if;
  if op='renew' then raise exception 'denied'; end if;
  if op='create' then
    perform pg_advisory_xact_lock(252592,3);
    t:=clock_timestamp();
    if (args->>'expires') is null or (args->>'until') is null or (args->>'left') is null
       then raise exception 'input'; end if;
    if coalesce(octet_length(args->>'seal'),0) not between 38 and 4096 then raise exception 'input'; end if;
    ttl:=least(t+interval '2 hours',to_timestamp((args->>'expires')::double precision/1000));
    if ttl<t+interval '10 seconds' then raise exception 'expired'; end if;
    if exists(select from sonora_private.sponsors where actor=actor_id and opened>t-interval '24 hours')
      then raise exception 'window'; end if;
    until_time:=least(t+interval '24 hours',to_timestamp((args->>'until')::double precision/1000));
    duration:=(args->>'ms')::integer;
    if duration is null or duration not in (600000,1800000,3600000,7200000) or duration>(args->>'left')::integer or until_time<t+interval '10 seconds'
      then raise exception 'limit'; end if;
    insert into public.sonora_shares(id,alias,lang,allowance,created_at,ends_at,authorized_until)
      values(sid,args->>'alias',args->>'lang',duration,t,until_time,least(ttl,until_time)) returning * into s;
    insert into sonora_private.sponsors(share_id,actor,sealed,opened) values(sid,actor_id,args->>'seal',t);
    return to_jsonb(s);
  end if;
  select * into s from public.sonora_shares where id=sid for update;
  if not found then raise exception 'missing'; end if;
  select * into strict donor from sonora_private.sponsors where share_id=sid;
  t:=clock_timestamp();
  if op='stop' then
    if donor.actor<>actor_id then raise exception 'denied'; end if;
    update sonora_private.sponsors set sealed=null where share_id=sid;
    update public.sonora_shares set stopped=true where id=sid returning * into s;
    delete from public.sonora_echoes where share_id=sid;
    return to_jsonb(s);
  end if;
  if op in ('thank','translate') then
    if donor.actor=actor_id then raise exception 'denied'; end if;
    if s.stopped or s.authorized_until<=t or donor.sealed is null then raise exception 'expired'; end if;
    duration:=(args->>'ms')::integer;
    if duration<1 or duration>(case when is_echo then 8000 else 90000 end)
       or s.spent+duration>s.allowance then raise exception 'limit'; end if;
    if is_echo then
      perform pg_advisory_xact_lock(252592,4);
      if exists(select from sonora_private.echo_jobs j where j.share_id=sid and j.actor=actor_id
        and j.echo and j.status<>'failed') then raise exception 'duplicate'; end if;
      if (select count(*) from sonora_private.echo_jobs j where j.share_id=sid and j.echo
          and j.status<>'failed')>=100 then raise exception 'full'; end if;
      if (select count(*) from sonora_private.echo_jobs j where j.echo and j.status<>'failed')>=1500
        then raise exception 'full'; end if;
    end if;
    if (select count(*) from sonora_private.echo_jobs j where j.actor=actor_id and j.share_id=sid
        and j.started>t-interval '1 minute')>=6 or
       (select count(*) from sonora_private.echo_jobs j where j.share_id=sid and j.status='pending')>=12
       then raise exception 'rate'; end if;
    -- Count the whole input before releasing a grant, even after waiting on a lock.
    if s.authorized_until<=clock_timestamp()+duration*interval '1 millisecond'
      then raise exception 'expired'; end if;
    insert into sonora_private.echo_jobs(id,share_id,actor,echo,ms)
      values((args->>'job')::uuid,sid,actor_id,is_echo,duration);
    update public.sonora_shares set spent=spent+duration where id=sid;
    return jsonb_build_object('seal',donor.sealed,'lang',s.lang,
      'deadline',floor(extract(epoch from s.authorized_until)*1000)::bigint);
  end if;
  select * into job from sonora_private.echo_jobs j where j.share_id=sid and j.actor=actor_id
    and j.id=(args->>'job')::uuid and j.status='pending' for update;
  if not found then raise exception 'missing'; end if;
  if op='fail' then
    update sonora_private.echo_jobs set status='failed' where id=job.id;
    if (args->>'unused')::boolean then
      update public.sonora_shares set spent=spent-job.ms where id=sid;
    end if;
    if s.spent>=s.allowance and not coalesce((args->>'unused')::boolean,false) and not exists(
      select 1 from sonora_private.echo_jobs q where q.share_id=sid and q.status='pending'
    ) then update sonora_private.sponsors set sealed=null where share_id=sid; end if;
    return '{}'::jsonb;
  end if;
  if op<>'finish' or s.stopped or s.ends_at<=t then raise exception 'expired'; end if;
  if job.echo then
    update public.sonora_shares set voices=voices+1 where id=sid returning * into s;
    insert into public.sonora_echoes(id,share_id,slot,country,lang,original,translated,ms)
      values(job.id,sid,s.voices,args->>'country',args->>'lang',args->>'original',args->>'translated',job.ms);
    insert into public.sonora_echo_audio(id,audio) values(job.id,args->>'audio');
  end if;
  update sonora_private.echo_jobs set status='done' where id=job.id;
  if s.spent>=s.allowance and not exists(
    select 1 from sonora_private.echo_jobs q where q.share_id=sid and q.status='pending'
  ) then update sonora_private.sponsors set sealed=null where share_id=sid; end if;
  return jsonb_build_object('id',job.id);
end $$;
revoke all on function public.sonora_echo_action(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.sonora_echo_action(text,uuid,uuid,jsonb) to service_role;
