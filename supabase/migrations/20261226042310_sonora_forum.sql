-- Only public post data is replicated. Authorship and individual votes are private.
create schema if not exists sonora_private;
revoke all on schema sonora_private from public, anon, authenticated;

create table public.sonora_posts (
  id text primary key,
  position bigint generated always as identity unique,
  parent_id text references public.sonora_posts(id) on delete restrict,
  root_id text not null,
  depth smallint not null default 0 check (depth between 0 and 32),
  board smallint check (board between 0 and 9),
  community text,
  title text,
  duration_ms int,
  wave text,
  is_op boolean not null default false,
  seed boolean not null default false,
  points integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  constraint valid_recording check (seed or (
    id = (id::uuid)::text
    and duration_ms is not null and duration_ms between 1 and 90000
    and wave is not null and wave ~ '^[A-Z]{88}$'
    and ((parent_id is null and community is not null and title is not null
          and length(trim(community)) between 1 and 24 and length(trim(title)) between 1 and 90)
      or (parent_id is not null and community is null and title is null and board is null))))
);
create index sonora_parent on public.sonora_posts (parent_id);
create index sonora_thread on public.sonora_posts (root_id, position);

-- The 93 sample clips remain in the static build. Keep just their stable IDs and relationships.
insert into public.sonora_posts (id, parent_id, root_id, depth, seed)
select n - 1 || '-' || j,
       case when j > 0 then n - 1 || '-' || (array[0,1,2,0])[j] end,
       n - 1 || '-0', (array[0,1,2,3,1])[j+1], true
from unnest(array[5,4,3,3,3,3,3,3,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,3,2,2,2,3,2,2,2])
with ordinality as threads(size,n), lateral generate_series(0, size-1) j;

create table public.sonora_authors (
  post_id text primary key references public.sonora_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade
);
create index sonora_authors_user on public.sonora_authors(user_id);

create table public.sonora_votes (
  post_id text not null references public.sonora_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  value smallint not null check (value in (-1,1)),
  primary key (post_id, user_id)
);
create index sonora_votes_user on public.sonora_votes(user_id);

alter table public.sonora_posts enable row level security;
alter table public.sonora_authors enable row level security;
alter table public.sonora_votes enable row level security;
revoke all on public.sonora_posts, public.sonora_votes, public.sonora_authors from public, anon, authenticated;
grant select on public.sonora_posts to anon, authenticated;
grant insert (id,parent_id,board,community,title,duration_ms,wave) on public.sonora_posts to authenticated;
grant select on public.sonora_authors to authenticated;
grant select, insert(post_id,value), update(value), delete on public.sonora_votes to authenticated;

create policy read_forum on public.sonora_posts for select to anon, authenticated using (true);
create policy publish_clip on public.sonora_posts for insert to authenticated
  with check ((select auth.uid()) is not null and not seed);
create policy own_posts on public.sonora_authors for select to authenticated using (user_id = (select auth.uid()));
create policy own_votes on public.sonora_votes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Resolve the parent on the server. Never accept a user ID, score or OP flag from a browser.
create function sonora_private.register_clip() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select from storage.objects where bucket_id='sonora-voices' and name=new.id||'.mp3'
      and owner_id=actor::text and metadata->>'mimetype'='audio/mpeg'
      and (metadata->>'size')::bigint between 1 and 560000 for update
  ) then raise exception 'Recording not available' using errcode='42501'; end if;
  if tg_when='BEFORE' then
    if new.parent_id is null then
      new.root_id := new.id;
      new.is_op := true;
    else
      select p.root_id, p.depth+1 into strict new.root_id, new.depth
        from public.sonora_posts p where p.id=new.parent_id;
      new.is_op := exists(select from public.sonora_authors
                          where post_id=new.root_id and user_id=actor);
    end if;
  else
    insert into public.sonora_authors(post_id,user_id) values(new.id,actor);
  end if;
  return new;
end $$;
revoke all on function sonora_private.register_clip() from public, anon, authenticated;
create trigger validate_clip before insert on public.sonora_posts
  for each row execute function sonora_private.register_clip();
create trigger assign_clip after insert on public.sonora_posts
  for each row execute function sonora_private.register_clip();

create function sonora_private.count_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Deletes can also come from removal of a temporary Auth account.
  if tg_op <> 'DELETE' and auth.uid() is distinct from new.user_id then
    raise exception 'Invalid voter' using errcode='42501';
  end if;
  update public.sonora_posts set points=points+coalesce(new.value,0)-coalesce(old.value,0)
    where id=coalesce(new.post_id,old.post_id);
  return null;
end $$;
revoke all on function sonora_private.count_vote() from public, anon, authenticated;
create trigger update_score after insert or delete or update on public.sonora_votes
  for each row execute function sonora_private.count_vote();

create function public.sonora_vote(target text, choice smallint) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if choice=0 then
    delete from public.sonora_votes where post_id=target and user_id=auth.uid();
  else
    insert into public.sonora_votes(post_id,value) values(target,choice)
      on conflict(post_id,user_id) do update set value=excluded.value
      where public.sonora_votes.value<>excluded.value;
  end if;
  return (select points from public.sonora_posts where id=target);
end $$;
revoke all on function public.sonora_vote(text,smallint) from public, anon;
grant execute on function public.sonora_vote(text,smallint) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('sonora-voices','sonora-voices',false,560000,array['audio/mpeg']);

-- The small Free pilot reserves storage headroom. Include interrupted uploads in both counts.
create function sonora_private.upload_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and (select count(*) from storage.objects where bucket_id='sonora-voices') < 1500
    and (select count(*) from storage.objects where bucket_id='sonora-voices'
         and owner_id=auth.uid()::text and created_at > now()-interval '1 hour') < 20
$$;
revoke all on function sonora_private.upload_allowed() from public, anon;
grant execute on function sonora_private.upload_allowed() to authenticated;
create policy upload_voice on storage.objects for insert to authenticated with check (
  bucket_id='sonora-voices' and owner_id=(select auth.uid())::text
  and name ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.]mp3$'
  and (select sonora_private.upload_allowed())
);
-- Scope public listening to the authenticated download route, never bucket listing or object metadata.
create policy hear_published_voice on storage.objects for select to anon, authenticated using (
  bucket_id='sonora-voices' and (
    (storage.allow_only_operation('storage.object.get_authenticated')
     and exists(select from public.sonora_posts p where p.id=split_part(name,'.',1) and not p.seed))
    or owner_id=(select auth.uid())::text)
);
create policy discard_unpublished_voice on storage.objects for delete to authenticated using (
  bucket_id='sonora-voices' and owner_id=(select auth.uid())::text
  and not exists (select from public.sonora_posts p where p.id=split_part(name,'.',1))
);

alter publication supabase_realtime add table public.sonora_posts;
