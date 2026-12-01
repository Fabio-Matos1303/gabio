begin;
set local timezone='America/Bahia';
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1100000-0000-4000-8000-000000000001','sharing-a@example.test','{"display_name":"Pessoa A"}'),
 ('a1100000-0000-4000-8000-000000000002','sharing-b@example.test','{"display_name":"Pessoa B"}'),
 ('a1100000-0000-4000-8000-000000000003','sharing-c@example.test','{"display_name":"Pessoa C"}');
insert into public.households(id,name,created_by) values
 ('a1200000-0000-4000-8000-000000000001','Casa sintética','a1100000-0000-4000-8000-000000000001'),
 ('a1200000-0000-4000-8000-000000000002','Outra casa sintética','a1100000-0000-4000-8000-000000000003');
insert into public.household_members(household_id,user_id,role) values
 ('a1200000-0000-4000-8000-000000000001','a1100000-0000-4000-8000-000000000001','owner'),
 ('a1200000-0000-4000-8000-000000000001','a1100000-0000-4000-8000-000000000002','member'),
 ('a1200000-0000-4000-8000-000000000002','a1100000-0000-4000-8000-000000000003','owner');
create temp table sharing_test_results(label text primary key,proposal jsonb,receipt jsonb);
grant select,insert,update on sharing_test_results to authenticated;
create function pg_temp.sharing_test_prepare(amount text, split text default 'equal', weight_a text default '1', weight_b text default '1') returns jsonb
language sql as $$ select public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','create_shared_expense','payload',jsonb_build_object(
 'description','Mercado sintético','amountMinor',amount,'currencyCode','BRL','occurredOn',(now() at time zone 'America/Bahia')::date,'categoryId',null,'splitMethod',split,
 'members',jsonb_build_array(jsonb_build_object('userId','a1100000-0000-4000-8000-000000000001','value',weight_a),jsonb_build_object('userId','a1100000-0000-4000-8000-000000000002','value',weight_b))))) $$;
create function pg_temp.sharing_test_confirm(p jsonb) returns jsonb language sql as $$
 select public.confirm_finance_sharing((p->>'commandId')::uuid,(p->>'proposalId')::uuid,p->>'commandHash') $$;
create function pg_temp.sharing_test_read() returns jsonb language sql as $$
 select public.read_finance_sharing(jsonb_build_object('month',to_char(now() at time zone 'America/Bahia','YYYY-MM'),'offset',0)) $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000001',true);
select is(pg_temp.sharing_test_read()->>'creditMinor','0','new household has zero balance');
insert into sharing_test_results values('market',pg_temp.sharing_test_prepare('30000'),null);
select is((select count(*)::integer from public.finance_shared_events),0,'prepare does not post economic records');
select is((select proposal#>>'{review,creditAfterMinor}' from sharing_test_results where label='market'),'15000','review includes exact impact');
select throws_ok($$select public.confirm_finance_sharing((proposal->>'commandId')::uuid,(proposal->>'proposalId')::uuid,repeat('0',64)) from sharing_test_results where label='market'$$,'42501',null,'tampered hash rejected');
update sharing_test_results set receipt=pg_temp.sharing_test_confirm(proposal) where label='market';
set constraints all immediate;
set constraints all deferred;
select is((select count(*)::integer from public.finance_shared_events),1,'one expense posted');
select is(pg_temp.sharing_test_read()->>'expenseMinor','30000','house expense counted once');
select is(pg_temp.sharing_test_read()->>'ownShareMinor','15000','own share counted');
select is(pg_temp.sharing_test_read()->>'creditMinor','15000','payer is creditor');
select is((select pg_temp.sharing_test_confirm(proposal)->>'replayed' from sharing_test_results where label='market'),'true','repeat confirmation returns receipt');
select is((select count(*)::integer from public.transactions),0,'shared expense does not duplicate legacy ledger');
select throws_ok($$insert into public.finance_shared_events(household_id) values('a1200000-0000-4000-8000-000000000001')$$,'42501',null,'direct insert denied');
select throws_ok($$update public.finance_shared_events set amount_minor=1$$,'42501',null,'direct update denied');
select throws_ok($$delete from public.finance_shared_shares$$,'42501',null,'direct child delete denied');
select throws_ok($$select * from app_private.finance_sharing_proposals$$,'42501',null,'proposals are internal');
select throws_ok($$select * from app_private.finance_sharing_receipts$$,'42501',null,'receipts are internal');
select throws_ok($$select pg_temp.sharing_test_prepare('10000','fixed','1','1')$$,'22023',null,'incorrect fixed sum rejected');
select throws_ok($$select pg_temp.sharing_test_prepare('10000','percentage','5000','4999')$$,'22023',null,'incorrect percentages rejected');
select throws_ok($$select pg_temp.sharing_test_prepare('invalid')$$,'22023',null,'malformed money rejected');

select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000002',true);
select is((select count(*)::integer from public.finance_shared_events),1,'other member reads shared expense');
select is((select count(*)::integer from public.finance_shared_shares),2,'other member reads shared shares');
select is(pg_temp.sharing_test_read()->>'creditMinor','-15000','other member owes its share');
select throws_ok($$select pg_temp.sharing_test_confirm(proposal) from sharing_test_results where label='market'$$,'42501',null,'other member cannot replay author proposal');
insert into sharing_test_results values('internet',pg_temp.sharing_test_prepare('8000'),null);
update sharing_test_results set receipt=pg_temp.sharing_test_confirm(proposal) where label='internet';
select is(pg_temp.sharing_test_read()->>'creditMinor','-11000','opposing payments net correctly');
insert into sharing_test_results(label,proposal) select 'settlement',public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','create_settlement','payload',
 jsonb_build_object('toUserId','a1100000-0000-4000-8000-000000000001','amountMinor','6000','currencyCode','BRL','occurredOn',(now() at time zone 'America/Bahia')::date)));
update sharing_test_results set receipt=pg_temp.sharing_test_confirm(proposal) where label='settlement';
select is(pg_temp.sharing_test_read()->>'creditMinor','-5000','partial settlement leaves fifty reais');
select is(pg_temp.sharing_test_read()->>'expenseMinor','38000','settlement is not a house expense');
select is(pg_temp.sharing_test_read()->>'ownShareMinor','19000','settlement is not a personal expense');
select throws_ok($$select public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','create_settlement','payload',
 jsonb_build_object('toUserId','a1100000-0000-4000-8000-000000000001','amountMinor','5001','currencyCode','BRL','occurredOn',current_date)))$$,'40001',null,'overpayment rejected');
select throws_ok($$select public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','reverse_shared_event','payload',
 jsonb_build_object('eventId',(select receipt->>'eventId' from sharing_test_results where label='market'),'reason','Correção sintética')))$$,'42501',null,'other member cannot reverse author expense');
insert into sharing_test_results(label,proposal) select 'reverse_settlement',public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','reverse_shared_event','payload',
 jsonb_build_object('eventId',(select receipt->>'eventId' from sharing_test_results where label='settlement'),'reason','Acerto sintético incorreto')));
update sharing_test_results set receipt=pg_temp.sharing_test_confirm(proposal) where label='reverse_settlement';
select is(pg_temp.sharing_test_read()->>'creditMinor','-11000','settlement reversal restores debt');
select throws_ok($$select public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','reverse_shared_event','payload',
 jsonb_build_object('eventId',(select receipt->>'eventId' from sharing_test_results where label='reverse_settlement'),'reason','Estornar estorno')))$$,'42501',null,'cannot reverse a reversal');
insert into sharing_test_results values('stale',pg_temp.sharing_test_prepare('100'),null);
insert into sharing_test_results values('fresh',pg_temp.sharing_test_prepare('101'),null);
update sharing_test_results set receipt=pg_temp.sharing_test_confirm(proposal) where label='fresh';
select throws_ok($$select pg_temp.sharing_test_confirm(proposal) from sharing_test_results where label='stale'$$,'40001',null,'stale review rejected');
select is(jsonb_typeof(pg_temp.sharing_test_read()#>'{entries,0,amountMinor}'),'string','monetary values transported as strings');

select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000003',true);
select is((select count(*)::integer from public.finance_shared_events),0,'other household cannot read events');
select is((select count(*)::integer from public.finance_shared_shares),0,'other household cannot read shares');
select is(pg_temp.sharing_test_read()->>'expenseMinor','0','other household aggregate does not leak');
select throws_ok($$select pg_temp.sharing_test_confirm(proposal) from sharing_test_results where label='market'$$,'42501',null,'other household cannot replay receipt');
select throws_ok($$select pg_temp.sharing_test_prepare('100')$$,'42501',null,'cross household participants rejected');

reset role;
update app_private.finance_sharing_proposals set expires_at=now()-interval '1 hour' where id=(select (proposal->>'proposalId')::uuid from sharing_test_results where label='market');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000001',true);
select is((select pg_temp.sharing_test_confirm(proposal)->>'replayed' from sharing_test_results where label='market'),'true','expired consumed proposal still recovers receipt');
select throws_ok($$select public.read_finance_sharing('{"month":"2026-11","offset":0,"sql":"select 1"}')$$,'22023',null,'query rejects extra fields');
select throws_ok($$select public.read_finance_sharing('{"month":"2026-13","offset":0}')$$,'22023',null,'query rejects invalid month');
reset role;
delete from public.household_members where user_id='a1100000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*)::integer from public.finance_shared_events),0,'removed member loses direct read');
select throws_ok($$select pg_temp.sharing_test_confirm(proposal) from sharing_test_results where label='market'$$,'42501',null,'removed member cannot replay receipt');
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$select pg_temp.sharing_test_read()$$,'28000',null,'missing identity rejected');
reset role;
set local role anon;
select throws_ok($$select public.read_finance_sharing('{"month":"2026-11","offset":0}')$$,'42501',null,'anonymous RPC denied');
select throws_ok($$select * from public.finance_shared_events$$,'42501',null,'anonymous table read denied');
reset role;
set constraints all immediate;
select * from finish();
rollback;
