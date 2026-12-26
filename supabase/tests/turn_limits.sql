-- A single rollback-only transaction. All identities and tickets are fixtures.
begin;
do $test$
declare
  caller uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  tab uuid := gen_random_uuid();
  code uuid := gen_random_uuid();
  room_key uuid := gen_random_uuid();
  now_ts timestamptz := clock_timestamp();
begin
  assert not has_function_privilege('anon','public.sonora_reserve_turn(uuid,uuid,uuid,uuid)','execute');
  assert not has_function_privilege('authenticated','public.sonora_reserve_turn(uuid,uuid,uuid,uuid)','execute');
  assert not has_table_privilege('authenticated','sonora_private.turn_issues','select');
  insert into auth.users(id,is_anonymous) values(caller,true),(peer,true);
  insert into sonora_private.calls(ticket,room,board,title,host,host_tab,host_until,guest,guest_tab,guest_until)
    values(code,room_key,1,'Private test',caller,tab,now_ts + interval '2 minutes',
           peer,gen_random_uuid(),now_ts + interval '2 minutes');
  set local role service_role;
  assert public.sonora_reserve_turn(caller,gen_random_uuid(),code,room_key)='not_member';
  assert public.sonora_reserve_turn(peer,tab,code,room_key)='not_member';
  assert public.sonora_reserve_turn(caller,tab,code,gen_random_uuid())='not_member';
  for i in 1..5 loop
    assert public.sonora_reserve_turn(caller,tab,code,room_key)='reserved';
  end loop;
  assert public.sonora_reserve_turn(caller,tab,code,room_key)='rate';
  reset role;
  update sonora_private.turn_issues set issued_at=now_ts-interval '25 hours' where actor=caller;
  insert into sonora_private.turn_issues(actor) select peer from generate_series(1,30);
  assert public.sonora_reserve_turn(caller,tab,code,room_key)='quota';
  update sonora_private.turn_issues set issued_at=now_ts-interval '25 hours' where actor=peer;
  insert into sonora_private.turn_issues(actor,issued_at)
    select peer,now_ts-interval '3 hours' from generate_series(1,500);
  assert public.sonora_reserve_turn(caller,tab,code,room_key)='quota';
  update sonora_private.turn_issues set issued_at=now_ts-interval '25 hours' where actor=peer;
  assert public.sonora_reserve_turn(caller,tab,code,room_key)='reserved';
  update sonora_private.calls set guest_until=now_ts-interval '10 seconds' where ticket=code;
  assert public.sonora_reserve_turn(caller,tab,code,room_key)='not_member';
end $test$;
select 'Room, identity, quota and expiry checks passed' as test;
rollback;
