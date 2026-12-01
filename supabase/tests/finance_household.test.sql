begin;
set local timezone='America/Bahia';
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('c1100000-0000-4000-8000-000000000001','household-a@example.test','{"display_name":"Pessoa A"}'),
 ('c1100000-0000-4000-8000-000000000002','household-b@example.test','{"display_name":"Pessoa B"}'),
 ('c1100000-0000-4000-8000-000000000003','household-c@example.test','{"display_name":"Pessoa C"}'),
 ('c1100000-0000-4000-8000-000000000004','household-d@example.test','{"display_name":"Pessoa D"}');
insert into public.households(id,name,created_by) values
 ('c1200000-0000-4000-8000-000000000001','Casa consulta sintética','c1100000-0000-4000-8000-000000000001'),
 ('c1200000-0000-4000-8000-000000000002','Outra casa consulta','c1100000-0000-4000-8000-000000000003');
insert into public.household_members(household_id,user_id,role) values
 ('c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001','owner'),
 ('c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000002','member'),
 ('c1200000-0000-4000-8000-000000000002','c1100000-0000-4000-8000-000000000003','owner');
insert into public.finance_categories(id,household_id,created_by,owner_user_id,visibility,name,kind,is_archived) values
 ('c1300000-0000-4000-8000-000000000001','c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001',null,'household','Categoria antiga','expense',true),
 ('c1300000-0000-4000-8000-000000000002','c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000002','c1100000-0000-4000-8000-000000000002','private','PRIVADO SENTINELA','expense',false);
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,kind,description,amount_minor,occurred_on,category_id,split_method)
select ('c1400000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001','expense',
 case when n=1 then 'Compra literal %_ sintética' else 'Compra sintética '||n end,100,current_date,'c1300000-0000-4000-8000-000000000001','equal' from generate_series(1,32) n;
insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor)
select e.id,e.household_id,m.user_id,50 from public.finance_shared_events e join public.household_members m using(household_id) where e.household_id='c1200000-0000-4000-8000-000000000001';
insert into public.finance_shared_events(household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on)
values('c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000002','c1100000-0000-4000-8000-000000000002','c1100000-0000-4000-8000-000000000001','settlement','Acerto sintético',100,current_date);
create temp table household_results(label text primary key,data jsonb);
grant all on household_results to authenticated;
create function pg_temp.query(extra jsonb default '{}') returns jsonb language sql as $$select public.read_finance_household(jsonb_build_object('month',to_char(current_date,'YYYY-MM'),'kind','all','categoryId',null,'payerUserId',null,'status','all','search','','cursor',null)||extra)$$;
create function pg_temp.preference(version integer default 0,own integer default 6001) returns jsonb language sql as $$
select public.prepare_finance_split_preference(jsonb_build_object('schemaVersion',1,'commandId',extensions.gen_random_uuid(),'type','set_own_split_preference','payload',jsonb_build_object('expectedVersion',version,'otherUserId','c1100000-0000-4000-8000-000000000002','splitMethod','percentage','ownBasisPoints',own)))$$;
create function pg_temp.confirm(p jsonb) returns jsonb language sql as $$select public.confirm_finance_split_preference((p->>'commandId')::uuid,(p->>'proposalId')::uuid,p->>'commandHash')$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000001',true);
select is(public.read_own_finance_split_preference()->>'version','0','default version zero');
select is(public.read_own_finance_split_preference()->>'ownBasisPoints','5000','default half share');
select is(public.read_own_finance_split_preference()->>'applicable','true','default applies to current pair');
insert into household_results values('page',pg_temp.query()),('proposal',pg_temp.preference()),('racing',pg_temp.preference());
select is(jsonb_array_length((select data->'entries' from household_results where label='page')),30,'first page bounded to thirty');
select is((select data->>'hasMore' from household_results where label='page'),'true','cursor available');
select is(jsonb_array_length(pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='page')))->'entries'),3,'second page has remaining entries');
select is((pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='page')))->>'hasMore'),'false','last page ends');
select ok(not exists(select 1 from jsonb_array_elements((select data->'entries' from household_results where label='page')) a
 join jsonb_array_elements(pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='page')))->'entries') b on a->>'id'=b->>'id'),'keyset pages do not overlap');
select is(jsonb_array_length(pg_temp.query('{"search":"%_"}')->'entries'),1,'search treats wildcard text literally');
select is(jsonb_array_length(pg_temp.query('{"kind":"settlement"}')->'entries'),1,'settlement filter');
select is(pg_temp.query('{"search":"absent"}')->>'expenseMinor','3200','list search preserves monthly expenses');
select is(pg_temp.query('{"kind":"settlement"}')->>'ownShareMinor','1600','settlement filter preserves monthly own shares');
select is(pg_temp.query('{"search":"absent"}')->>'creditMinor','1500','credit not narrowed by list');
select is(jsonb_array_length(pg_temp.query('{"categoryId":"c1300000-0000-4000-8000-000000000001"}')->'entries'),30,'archived shared category filter works');
select is(jsonb_array_length(pg_temp.query()->'categories'),0,'archived categories unavailable for new expense');
select is(jsonb_array_length(pg_temp.query()->'filterCategories'),1,'archived categories in filter options');
select ok(pg_temp.query()::text not like '%SENTINELA%','private category omitted from list and filter options');
select is(jsonb_array_length(pg_temp.query('{"payerUserId":"c1100000-0000-4000-8000-000000000002"}')->'entries'),1,'payer filter');
select is(jsonb_array_length(pg_temp.query('{"payerUserId":"c1100000-0000-4000-8000-000000000003"}')->'entries'),0,'foreign payer yields no rows');
select throws_ok($$select pg_temp.query(jsonb_build_object('kind','expense','cursor',(select data->'nextCursor' from household_results where label='page')))$$,'40001',null,'cursor cannot be reused with other filters');
select throws_ok($$select pg_temp.query('{"status":null}')$$,'22023',null,'null filter rejected');
select throws_ok($$select pg_temp.query('{"kind":5}')$$,'22023',null,'wrong filter type rejected');
select throws_ok($$select pg_temp.query('{"accountId":null}')$$,'22023',null,'private or unknown filter rejected');
select throws_ok($$select pg_temp.query('{"cursor":{"date":"2026-02-30","id":"c1400000-0000-4000-8000-000000000001","token":"x"}}')$$,'22023',null,'invalid cursor date rejected');
select is(public.read_own_finance_split_preference()->>'version','0','prepare does not mutate preference');
select throws_ok($$select public.confirm_finance_split_preference((data->>'commandId')::uuid,(data->>'proposalId')::uuid,repeat('0',64)) from household_results where label='proposal'$$,'42501',null,'hash tampering rejected');
select is((select pg_temp.confirm(data)->>'version' from household_results where label='proposal'),'1','confirmation saves expected version');
select is(public.read_own_finance_split_preference()->>'ownBasisPoints','6001','exact basis points retained');
select throws_ok($$select pg_temp.confirm(data) from household_results where label='racing'$$,'40001',null,'competing version has one winner');
select is((select pg_temp.confirm(data)->>'replayed' from household_results where label='proposal'),'true','same confirmation replays');
select is(pg_temp.query()->>'snapshotToken',(select data->>'snapshotToken' from household_results where label='page'),'own private preference does not change shared token');
select throws_ok($$select * from app_private.finance_split_preferences$$,'42501',null,'preference table inaccessible directly');
select throws_ok($$select * from app_private.finance_preference_proposals$$,'42501',null,'preference proposals internal');
select throws_ok($$select * from app_private.finance_preference_receipts$$,'42501',null,'preference receipts internal');
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000002',true);
select is(public.read_own_finance_split_preference()->>'version','0','other member does not read saved preference');
select is(public.read_own_finance_split_preference()->>'ownBasisPoints','5000','other member retains own default');
select throws_ok($$select pg_temp.confirm(data) from household_results where label='proposal'$$,'42501',null,'other actor cannot confirm proposal');
select throws_ok($$select pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='page')))$$,'40001',null,'cursor bound to actor');
reset role;
update app_private.finance_preference_proposals set expires_at=now()-interval '1 day' where id=(select (data->>'proposalId')::uuid from household_results where label='proposal');
update public.profiles set display_name='Pessoa B atualizada' where id='c1100000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000001',true);
select is((select pg_temp.confirm(data)->>'replayed' from household_results where label='proposal'),'true','receipt replay precedes expiry and changed name');
select throws_ok($$select pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='page')))$$,'40001',null,'changed shared member name invalidates cursor');
insert into household_results values('before_reverse',pg_temp.query());
-- A command through the existing protocol increments the same shared revision.
create function pg_temp.reverse_original() returns jsonb language plpgsql as $$declare q jsonb;begin
q:=public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','reverse_shared_event','payload',jsonb_build_object('eventId','c1400000-0000-4000-8000-000000000001','reason','Correção sintética')));
return public.confirm_finance_sharing((q->>'commandId')::uuid,(q->>'proposalId')::uuid,q->>'commandHash');end$$;
select lives_ok($$select pg_temp.reverse_original()$$,'legacy shared command still works');
select throws_ok($$select pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='before_reverse')))$$,'40001',null,'new ledger event invalidates cursor');
select is(jsonb_array_length(pg_temp.query('{"status":"reversed"}')->'entries'),2,'reversed filter includes original and inverse');
select is(jsonb_array_length(pg_temp.query('{"status":"active","search":"%_"}')->'entries'),0,'active filter excludes original after reversal');
reset role;
-- Categories outside the UI option limit must still participate in the token.
insert into public.finance_categories(household_id,created_by,name,kind)
select 'c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001','Categoria sintética '||lpad(n::text,4,'0'),'expense' from generate_series(1,1000) n;
insert into public.finance_categories(id,household_id,created_by,name,kind) values('c1300000-0000-4000-8000-000000009999','c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000001','zzzz Categoria fora do recorte','expense');
set local role authenticated;
insert into household_results values('before_rename',pg_temp.query());
reset role;
update public.finance_categories set name='zzzzz Categoria renomeada' where id='c1300000-0000-4000-8000-000000009999';
set local role authenticated;
select throws_ok($$select pg_temp.query(jsonb_build_object('cursor',(select data->'nextCursor' from household_results where label='before_rename')))$$,'40001',null,'category outside option window still invalidates token');
reset role;
delete from public.household_members where household_id='c1200000-0000-4000-8000-000000000001' and user_id='c1100000-0000-4000-8000-000000000002';
insert into public.household_members(household_id,user_id) values('c1200000-0000-4000-8000-000000000001','c1100000-0000-4000-8000-000000000004');
set local role authenticated;
select is(public.read_own_finance_split_preference()->>'applicable','false','membership change invalidates saved default');
select is(public.read_own_finance_split_preference()->>'ownBasisPoints','5000','changed pair uses safe half split');
select is(public.read_own_finance_split_preference()->>'version','1','version retained to replace obsolete preference safely');
select throws_ok($$select pg_temp.preference(1)$$,'42501',null,'cannot save default for former member');
select is((select pg_temp.confirm(data)->>'replayed' from household_results where label='proposal'),'true','authorized replay remains historical after pair change');
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000002',true);
select throws_ok($$select public.read_own_finance_split_preference()$$,'42501',null,'removed member preference denied');
select throws_ok($$select pg_temp.query()$$,'42501',null,'removed member list denied');
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000003',true);
select is(jsonb_array_length(pg_temp.query()->'entries'),0,'third party only sees own empty household');
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$select public.read_own_finance_split_preference()$$,'28000',null,'missing actor rejected');
set local role anon;
select throws_ok($$select public.read_own_finance_split_preference()$$,'42501',null,'anonymous preference endpoint denied');
select throws_ok($$select pg_temp.query()$$,'42501',null,'anonymous query endpoint denied');
reset role;
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relname in ('finance_split_preferences','finance_preference_proposals','finance_preference_receipts') and c.relrowsecurity),3,'all new user tables have RLS');
insert into app_private.finance_preference_proposals(actor_id,household_id,command_id,command,command_hash,review)
select 'c1100000-0000-4000-8000-000000000001','c1200000-0000-4000-8000-000000000001',extensions.gen_random_uuid(),'{}',repeat('0',64),'{}' from generate_series(1,100);
set local role authenticated;
select set_config('request.jwt.claim.sub','c1100000-0000-4000-8000-000000000001',true);
select throws_ok($$select pg_temp.preference(1)$$,'54000',null,'pending private proposals bounded');
select * from finish();
rollback;
