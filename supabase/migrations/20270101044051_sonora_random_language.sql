-- Only a private random ticket stores this preference. NULL identifies a
-- separate unrestricted queue so a specific language can never silently widen.
alter table sonora_private.calls add column random_language text
  check (random_language is null or
    (random_pool is not null and random_language in ('zh','en','ja','ko','es','pt','fr','de','it','ru','hi','id','vi')));

create or replace function sonora_private.live_action(
  operation text, instance uuid, target uuid, section smallint, label text, example text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  c sonora_private.calls%rowtype;
  t timestamptz := clock_timestamp();
  deadline timestamptz;
  pool smallint;
  chat_lang text;
  avoid uuid;
  entry jsonb;
begin
  if actor is null or instance is null then raise insufficient_privilege; end if;
  deadline := t + interval '90 seconds';
  if operation in ('create','join','random','next') then
    -- Share the existing critical section so an identity cannot be queued
    -- in two modes at once, even from two browser tabs.
    perform pg_advisory_xact_lock(252592, 1);
    t := clock_timestamp();
    deadline := t + interval '90 seconds';
    delete from sonora_private.calls where host_until<=t or guest_until<=t;
    if operation='next' then
      select * into c from sonora_private.calls where ticket=target and random_pool is not null
        and guest is not null and ((host=actor and host_tab=instance) or (guest=actor and guest_tab=instance))
        for update;
      if not found then return jsonb_build_object('type','gone'); end if;
      pool:=c.random_pool;
      chat_lang:=c.random_language;
      avoid:=case when c.host=actor then c.guest else c.host end;
      delete from sonora_private.calls where ticket=c.ticket;
    elsif operation='random' then
      -- The existing optional label argument carries a language code only
      -- for a random search. Topic titles and the original RPC stay intact.
      if (section is not null and section not between 0 and 9)
         or (label is not null and label not in ('zh','en','ja','ko','es','pt','fr','de','it','ru','hi','id','vi')) then
        return jsonb_build_object('type','invalid');
      end if;
      pool:=coalesce(section,-1);
      chat_lang:=label;
    end if;
    if exists(select from sonora_private.calls where host=actor or guest=actor) then
      return jsonb_build_object('type','busy');
    end if;
    if pool is not null then
      -- No public ticket, no title supplied by either party, no slot for a third listener.
      select * into c from sonora_private.calls
        where random_pool=pool and guest is null and host_until>t
          and random_language is not distinct from chat_lang
          and host<>actor and host is distinct from avoid and skip_actor is distinct from actor
        order by random() limit 1 for update;
      if not found then
        insert into sonora_private.calls(board,title,host,host_tab,host_until,random_pool,skip_actor,random_language)
          values(greatest(pool,0),'Live',actor,instance,deadline,pool,avoid,chat_lang)
          returning * into c;
      end if;
    elsif operation='create' then
      if label is null or section is null or section not between 0 and 9
        or length(trim(label)) not between 1 and 48 or label ~ '[[:cntrl:]]'
        or (example is not null and example !~ ('^b'||section||'-[0-9]{1,4}$'))
      then return jsonb_build_object('type','invalid'); end if;
      select * into c from sonora_private.calls where sample=example and random_pool is null and guest is null for update;
      if not found then
        insert into sonora_private.calls(board,title,sample,host,host_tab,host_until)
          values(section,trim(label),example,actor,instance,deadline) returning * into c;
        insert into public.sonora_offers(key,board,title,sample,expires_at)
          values(c.ticket,c.board,c.title,c.sample,deadline);
      end if;
    else
      select * into c from sonora_private.calls where ticket=target and random_pool is null and guest is null for update;
      if not found then return jsonb_build_object('type','gone'); end if;
    end if;
    if c.host<>actor then
      update sonora_private.calls set guest=actor, guest_tab=instance, guest_until=deadline, skip_actor=null
        where ticket=c.ticket and guest is null returning * into strict c;
      if c.random_pool is null then delete from public.sonora_offers where key=c.ticket; end if;
    end if;
  elsif operation in ('cancel','pulse') then
    select * into c from sonora_private.calls where ticket=target
      and ((host=actor and host_tab=instance) or (guest=actor and guest_tab=instance)) for update;
    if not found then return jsonb_build_object('type','gone'); end if;
    if operation='cancel' or c.host_until<=t or c.guest_until<=t then
      delete from sonora_private.calls where ticket=c.ticket;
      return jsonb_build_object('type','gone');
    end if;
    -- Fast status checks for a private match must not rewrite a row on every tick.
    if c.host=actor and (c.random_pool is null or c.host_until<=t+interval '72 seconds') then
      update sonora_private.calls set host_until=deadline where ticket=c.ticket;
      if c.guest is null and c.random_pool is null then
        update public.sonora_offers set expires_at=deadline where key=c.ticket;
      end if;
    elsif c.guest=actor and (c.random_pool is null or c.guest_until<=t+interval '72 seconds') then
      update sonora_private.calls set guest_until=deadline where ticket=c.ticket;
    end if;
  else
    return jsonb_build_object('type','invalid');
  end if;
  entry:=jsonb_strip_nulls(jsonb_build_object(
    'key',c.ticket,'title',c.title,'board',c.board,'sample',c.sample,
    'subject',case when c.guest is not null then 'sonora-call:'||c.room end));
  if c.random_pool is not null then
    entry:=entry || jsonb_build_object('random',true,'board',nullif(c.random_pool,-1),
      'language',c.random_language);
  end if;
  return jsonb_build_object('type',case when c.guest is null then 'waiting' else 'matched' end,
    'guest',actor=c.guest,'entry',entry);
end $$;
