-- The two apps share a database, not schema ownership or API access.
-- Fail if either name is already in use. Never adopt an existing role.
create role gameranking_owner nologin noinherit nocreatedb nocreaterole;
grant gameranking_owner to postgres with inherit false, set true;
create schema gameranking authorization gameranking_owner;

-- Use a scoped role for future migrations. No changes to the default
-- privileges of postgres, public, the API roles or Sonora.
set local role gameranking_owner;
revoke all on schema gameranking from public, anon, authenticated, service_role, authenticator;
alter default privileges for role gameranking_owner revoke execute on functions from public;
alter default privileges for role gameranking_owner revoke usage on types from public;
comment on schema gameranking is 'GameRanking private data. Use SET LOCAL ROLE gameranking_owner in an explicit transaction.';
reset role;
