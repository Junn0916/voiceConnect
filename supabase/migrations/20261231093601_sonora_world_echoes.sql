-- Only intentionally public fields participate in Realtime. No credential, identity or IP.
create table public.sonora_shares (
  id uuid primary key,
  alias text not null default '' check (char_length(alias)<=16 and alias !~ '[[:cntrl:]]'),
  lang text not null check(lang in ('zh','en','ja','ko','es','pt','fr','de','it','ru','hi','id','vi')),
  allowance integer not null check(allowance in (600000,1800000,3600000,10800000)),
  spent integer not null default 0 check(spent between 0 and allowance),
  voices integer not null default 0 check(voices between 0 and 100),
  created_at timestamptz not null default now(),
  ends_at timestamptz not null check(ends_at<=created_at+interval '24 hours'),
  authorized_until timestamptz not null check(authorized_until<=ends_at),
  stopped boolean not null default false
);
create index sonora_shares_recent on public.sonora_shares(created_at desc);
create table sonora_private.sponsors (
  share_id uuid primary key references public.sonora_shares on delete cascade,
  actor uuid not null,
  sealed text,
  opened timestamptz not null default now()
);
create index sonora_sponsors_actor on sonora_private.sponsors(actor,opened);
-- Requests are reserved before contacting the provider. Interrupted streams cannot be replayed for free.
create table sonora_private.echo_jobs (
  id uuid primary key,
  share_id uuid not null references public.sonora_shares on delete cascade,
  actor uuid not null,
  echo boolean not null,
  ms integer not null check(ms between 1 and 90000 and (not echo or ms<=8000)),
  started timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','done','failed'))
);
create index sonora_jobs_actor on sonora_private.echo_jobs(actor,started);
create index sonora_jobs_share on sonora_private.echo_jobs(share_id,started);
create unique index sonora_one_thanks on sonora_private.echo_jobs(share_id,actor)
  where echo and status<>'failed';
create table public.sonora_echoes (
  id uuid primary key,
  share_id uuid not null references public.sonora_shares on delete cascade,
  slot smallint not null check(slot between 1 and 100),
  country text check(country ~ '^[A-Z]{2}$'),
  lang text not null check(lang ~ '^[a-z]{2}$'),
  original text not null check(char_length(original) between 1 and 600),
  translated text not null check(char_length(translated) between 1 and 600),
  ms integer not null check(ms between 1 and 8000),
  unique(share_id,slot)
);
-- MP3 payloads live separately from the stream of metadata. Capped globally, automatically removed.
create table public.sonora_echo_audio (
  id uuid primary key references public.sonora_echoes on delete cascade,
  audio text not null check(octet_length(audio) between 100 and 72000)
);
alter table public.sonora_shares enable row level security;
alter table public.sonora_echoes enable row level security;
alter table public.sonora_echo_audio enable row level security;
alter table sonora_private.sponsors enable row level security;
alter table sonora_private.echo_jobs enable row level security;
revoke all on public.sonora_shares,public.sonora_echoes,public.sonora_echo_audio,
  sonora_private.sponsors,sonora_private.echo_jobs from public,anon,authenticated;
grant select on public.sonora_shares,public.sonora_echoes,public.sonora_echo_audio to anon,authenticated;
grant usage on schema sonora_private to service_role;
grant select,insert,update,delete on public.sonora_shares,public.sonora_echoes,public.sonora_echo_audio,
  sonora_private.sponsors,sonora_private.echo_jobs to service_role;
create policy visible_shares on public.sonora_shares for select to anon,authenticated
  using (not stopped and ends_at>now());
create policy audible_thanks on public.sonora_echoes for select to anon,authenticated
  using (exists(select 1 from public.sonora_shares s where s.id=share_id));
create policy published_sound on public.sonora_echo_audio for select to anon,authenticated
  using (exists(select 1 from public.sonora_echoes e where e.id=sonora_echo_audio.id));
alter publication supabase_realtime add table public.sonora_shares, public.sonora_echoes;

-- Called only by the authenticated Edge Function. actor is resolved by GoTrue.
create function public.sonora_echo_action(op text, actor_id uuid, sid uuid, args jsonb)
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
      select jsonb_agg(to_jsonb(a) order by a.created_at desc) from public.sonora_shares a
      join sonora_private.sponsors p on p.share_id=a.id
      where p.actor=actor_id and p.opened>t-interval '24 hours'
    ),'[]'::jsonb),'sent',coalesce((
      select jsonb_agg(j.share_id) from sonora_private.echo_jobs j where j.actor=actor_id
        and j.echo and j.status='done' and j.started>t-interval '24 hours'
    ),'[]'::jsonb));
  end if;
  if sid is null then raise exception 'input'; end if;
  if op in ('create','renew') then
    if coalesce(octet_length(args->>'seal'),0) not between 38 and 4096 then raise exception 'input'; end if;
    ttl:=least(t+interval '2 hours',to_timestamp((args->>'expires')::double precision/1000));
    if ttl<t+interval '10 seconds' then raise exception 'expired'; end if;
  end if;
  if op='create' then
    perform pg_advisory_xact_lock(252592,3);
    if exists(select from sonora_private.sponsors where actor=actor_id and opened>t-interval '24 hours')
      then raise exception 'window'; end if;
    until_time:=least(t+interval '24 hours',to_timestamp((args->>'until')::double precision/1000));
    duration:=(args->>'ms')::integer;
    if duration>10800000 or duration>(args->>'left')::integer or until_time<t+interval '10 seconds'
      then raise exception 'limit'; end if;
    insert into public.sonora_shares(id,alias,lang,allowance,created_at,ends_at,authorized_until)
      values(sid,args->>'alias',args->>'lang',duration,t,until_time,least(ttl,until_time)) returning * into s;
    insert into sonora_private.sponsors(share_id,actor,sealed,opened) values(sid,actor_id,args->>'seal',t);
    return to_jsonb(s);
  end if;
  select * into s from public.sonora_shares where id=sid for update;
  if not found then raise exception 'missing'; end if;
  select * into strict donor from sonora_private.sponsors where share_id=sid;
  if op in ('stop','renew') then
    if donor.actor<>actor_id then raise exception 'denied'; end if;
    if op='stop' then
      update sonora_private.sponsors set sealed=null where share_id=sid;
      update public.sonora_shares set stopped=true where id=sid returning * into s;
      delete from public.sonora_echoes where share_id=sid;
    else
      if s.stopped or s.ends_at<=t or s.spent>=s.allowance then raise exception 'expired'; end if;
      update sonora_private.sponsors set sealed=args->>'seal' where share_id=sid;
      update public.sonora_shares set authorized_until=least(ttl,s.ends_at) where id=sid returning * into s;
    end if;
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
    insert into sonora_private.echo_jobs(id,share_id,actor,echo,ms)
      values((args->>'job')::uuid,sid,actor_id,is_echo,duration);
    update public.sonora_shares set spent=spent+duration where id=sid;
    return jsonb_build_object('seal',donor.sealed,'lang',s.lang);
  end if;
  select * into job from sonora_private.echo_jobs j where j.share_id=sid and j.actor=actor_id
    and j.id=(args->>'job')::uuid and j.status='pending' for update;
  if not found then raise exception 'missing'; end if;
  if op='fail' then
    update sonora_private.echo_jobs set status='failed' where id=job.id;
    if (args->>'unused')::boolean then
      update public.sonora_shares set spent=spent-job.ms where id=sid;
    end if;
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
  return jsonb_build_object('id',job.id);
end $$;
revoke all on function public.sonora_echo_action(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.sonora_echo_action(text,uuid,uuid,jsonb) to service_role;
select cron.schedule('sonora-purge-echoes','*/5 * * * *',$clean$
  update sonora_private.sponsors p set sealed=null from public.sonora_shares s where s.id=p.share_id
    and p.sealed is not null and s.authorized_until<=now();
  update sonora_private.echo_jobs set status='failed' where status='pending' and started<now()-interval '4 minutes';
  delete from public.sonora_echoes e using public.sonora_shares s where e.share_id=s.id and s.ends_at<=now();
  delete from public.sonora_shares where created_at<=now()-interval '24 hours';
$clean$);
