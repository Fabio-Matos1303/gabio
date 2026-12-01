begin;
set local timezone='America/Bahia';
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('a2100000-0000-4000-8000-000000000001','personal-a@example.test','{"display_name":"Pessoa A"}'),
 ('a2100000-0000-4000-8000-000000000002','personal-b@example.test','{"display_name":"Pessoa B"}'),
 ('a2100000-0000-4000-8000-000000000003','personal-c@example.test','{"display_name":"Pessoa C"}');
insert into public.households(id,name,created_by) values
 ('a2200000-0000-4000-8000-000000000001','Casa pessoal sintética','a2100000-0000-4000-8000-000000000001'),
 ('a2200000-0000-4000-8000-000000000002','Outra casa pessoal sintética','a2100000-0000-4000-8000-000000000003');
insert into public.household_members(household_id,user_id,role) values
 ('a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','owner'),
 ('a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000002','member'),
 ('a2200000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000003','owner');
insert into public.financial_accounts(id,household_id,owner_user_id,created_by,visibility,name,account_type) values
 ('a2300000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','Conta A','checking'),
 ('a2300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','private','Conta B oculta','checking'),
 ('a2300000-0000-4000-8000-000000000003','a2200000-0000-4000-8000-000000000001',null,'a2100000-0000-4000-8000-000000000001','household','Conta conjunta legada','checking');
insert into public.finance_categories(id,household_id,owner_user_id,created_by,visibility,name,kind) values
 ('a2400000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','Categoria A','both'),
 ('a2400000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','private','Categoria B oculta','both');

insert into public.transactions(id,household_id,account_id,owner_user_id,created_by,visibility,direction,amount_minor,description,occurred_on,idempotency_key) values
 ('a2500000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','income',100000,'Receita A sintética',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid()),
 ('a2500000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','expense',20000,'Despesa A sintética',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid()),
 ('a2500000-0000-4000-8000-000000000003','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','private','income',777777,'Receita B oculta',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid()),
 ('a2500000-0000-4000-8000-000000000004','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','private','expense',33333,'Despesa B oculta',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid()),
 ('a2500000-0000-4000-8000-000000000005','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000003',null,'a2100000-0000-4000-8000-000000000001','household','expense',99999,'Compra conjunta antiga',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid()),
 ('a2500000-0000-4000-8000-000000000006','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','expense',5000,'Previsão futura A',(now() at time zone 'America/Bahia')::date+1,extensions.gen_random_uuid());
insert into public.transactions(household_id,account_id,owner_user_id,created_by,visibility,direction,amount_minor,description,occurred_on,idempotency_key,reversal_of_id) values
 ('a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','income',5000,'Cancelamento da previsão',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid(),'a2500000-0000-4000-8000-000000000006');
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,kind,description,amount_minor,occurred_on,split_method) values
 ('a2600000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','expense','Mercado da casa',30000,(now() at time zone 'America/Bahia')::date,'equal');
insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor) values
 ('a2600000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001',15000),
 ('a2600000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000002',15000);
insert into public.finance_shared_events(household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on) values
 ('a2200000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000001','settlement','Acerto sintético',6000,(now() at time zone 'America/Bahia')::date);
set constraints all immediate;
set constraints all deferred;

create function pg_temp.personal_read(requested_kind text default 'all',search_text text default '',page_offset integer default 0) returns jsonb language sql as $$
 select public.read_personal_finance(jsonb_build_object('month',to_char(now() at time zone 'America/Bahia','YYYY-MM'),'offset',page_offset,'kind',requested_kind,'search',search_text)) $$;
create temp table personal_saved(value jsonb);
grant all on personal_saved to authenticated;
create function pg_temp.reverse_private(id uuid) returns jsonb language plpgsql as $$
declare p jsonb;
begin p:=public.prepare_finance_command(jsonb_build_object('commandId',extensions.gen_random_uuid(),'type','reverse_transaction','payload',jsonb_build_object('transactionId',id,'reason','Correção sintética')));
 return public.confirm_finance_command((p->>'commandId')::uuid,(p->>'proposalId')::uuid,p->>'commandHash'); end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000001',true);
select is(pg_temp.personal_read()->>'incomeMinor','100000','only own private income');
select is(pg_temp.personal_read()->>'privateExpenseMinor','20000','only own private expense, future cancellation excluded');
select is(pg_temp.personal_read()->>'sharedExpenseMinor','15000','only actor shared share included');
select is(pg_temp.personal_read()->>'expenseMinor','35000','personal and shared expense combined once');
select is(pg_temp.personal_read()->>'resultMinor','65000','economic result exact');
select is(pg_temp.personal_read()->>'creditMinor','9000','settlement affects credit separately');
select is(jsonb_array_length(pg_temp.personal_read()->'entries'),3,'only two private entries and one share visible');
select is(jsonb_array_length(pg_temp.personal_read()->'accounts'),1,'only own private accounts offered');
select is(pg_temp.personal_read()#>>'{accounts,0,name}','Conta A','own account name visible');
select is(jsonb_array_length(pg_temp.personal_read()->'categories'),1,'other member private category excluded');
select ok(pg_temp.personal_read()::text not like '%oculta%','private names and descriptions do not leak');
select ok(pg_temp.personal_read()::text not like '%99999%','legacy household expense not assigned to actor');
select is(jsonb_array_length(pg_temp.personal_read('income')->'entries'),1,'income filter limits list');
select is(pg_temp.personal_read('income')->>'expenseMinor','35000','list filter does not change monthly totals');
select is(jsonb_array_length(pg_temp.personal_read('all','Mercado')->'entries'),1,'description search includes own shared entry');
select is(jsonb_array_length(pg_temp.personal_read('all','%')->'entries'),0,'search treats wildcard literally');
select is(pg_temp.personal_read('all','Mercado')->>'snapshotToken',pg_temp.personal_read()->>'snapshotToken','same monthly snapshot independent of list filters');
insert into personal_saved values(pg_temp.personal_read());
reset role;
insert into public.transactions(household_id,account_id,owner_user_id,created_by,visibility,direction,amount_minor,description,occurred_on,idempotency_key) values
 ('a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','a2100000-0000-4000-8000-000000000002','private','expense',76543,'Outra despesa B oculta',(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid());
set local role authenticated;
select is(pg_temp.personal_read()->>'snapshotToken',(select value->>'snapshotToken' from personal_saved),'other member private write does not alter token');
select is(pg_temp.personal_read()->>'resultMinor','65000','other member private write does not alter aggregate');
select lives_ok($$select pg_temp.reverse_private('a2500000-0000-4000-8000-000000000002')$$,'own expense can be reversed via confirmed command');
select is(pg_temp.personal_read()->>'privateExpenseMinor','0','expense reversal reduces expense');
select is(pg_temp.personal_read()->>'incomeMinor','100000','expense reversal does not become income');
select is(pg_temp.personal_read()->>'resultMinor','85000','result recalculates after expense reversal');
select isnt(pg_temp.personal_read()->>'snapshotToken',(select value->>'snapshotToken' from personal_saved),'own reversal invalidates page snapshot');
select lives_ok($$select pg_temp.reverse_private('a2500000-0000-4000-8000-000000000001')$$,'own income can be reversed');
select is(pg_temp.personal_read()->>'incomeMinor','0','income reversal reduces income');
select is(pg_temp.personal_read()->>'expenseMinor','15000','income reversal does not increase expense');
select is(pg_temp.personal_read()->>'resultMinor','-15000','negative economic result preserved');
reset role;
insert into public.transactions(id,household_id,account_id,owner_user_id,created_by,visibility,direction,amount_minor,description,occurred_on,idempotency_key) values
 ('a2500000-0000-4000-8000-000000000007','a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','expense',5000,'Despesa do mês anterior',date_trunc('month',now() at time zone 'America/Bahia')::date-1,extensions.gen_random_uuid());
set local role authenticated;
select lives_ok($$select pg_temp.reverse_private('a2500000-0000-4000-8000-000000000007')$$,'previous month expense can be corrected now');
select is(pg_temp.personal_read()->>'privateExpenseMinor','-5000','previous month reversal becomes current net expense correction');
select is(pg_temp.personal_read()->>'incomeMinor','0','negative expense correction never becomes income');
select throws_ok($$select public.read_personal_finance('{"month":"2026-11","offset":0,"kind":"all","search":"","actorUserId":"a2100000-0000-4000-8000-000000000002"}')$$,'22023',null,'actor cannot be chosen by request');
select throws_ok($$select pg_temp.personal_read('all','',-1)$$,'22023',null,'negative offset rejected');
select throws_ok($$select pg_temp.personal_read('invalid')$$,'22023',null,'unknown filter rejected');
select throws_ok($$select pg_temp.personal_read('all',repeat('a',121))$$,'22023',null,'search length bounded');
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000002',true);
select is(pg_temp.personal_read()->>'incomeMinor','777777','other member reads own income');
select is(pg_temp.personal_read()->>'privateExpenseMinor','109876','other member reads own expenses');
select is(pg_temp.personal_read()->>'sharedExpenseMinor','15000','other member reads own shared participation');
select ok(pg_temp.personal_read()::text not like '%Conta A%','member cannot see owner private account');
select throws_ok($$select pg_temp.reverse_private('a2500000-0000-4000-8000-000000000006')$$,'40001',null,'other member cannot mutate owner future record');
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000001',true);
delete from personal_saved;
insert into personal_saved values(pg_temp.personal_read());
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000002',true);
select lives_ok($$select pg_temp.reverse_private('a2500000-0000-4000-8000-000000000004')$$,'other member corrects own private expense');
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000001',true);
select is(pg_temp.personal_read()->>'snapshotToken',(select value->>'snapshotToken' from personal_saved),'other member private reversal does not change token');
reset role;
insert into public.transactions(household_id,account_id,owner_user_id,created_by,visibility,direction,amount_minor,description,occurred_on,idempotency_key)
 select 'a2200000-0000-4000-8000-000000000001','a2300000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','a2100000-0000-4000-8000-000000000001','private','expense',1,'Item sintético de página '||i,(now() at time zone 'America/Bahia')::date,extensions.gen_random_uuid() from generate_series(1,31) i;
set local role authenticated;
select is(jsonb_array_length(pg_temp.personal_read()->'entries'),30,'first page bounded to thirty records');
select is(pg_temp.personal_read()->>'hasMore','true','first page reports continuation');
select is(jsonb_array_length(pg_temp.personal_read('all','',30)->'entries'),7,'remaining records on second page');
select is(pg_temp.personal_read('all','',30)->>'hasMore','false','last page reports completion');
select is(pg_temp.personal_read('all','',30)->>'expenseMinor','10031','totals cover whole month on every page');
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000003',true);
select is(pg_temp.personal_read()->>'incomeMinor','0','other household income isolated');
select is(jsonb_array_length(pg_temp.personal_read()->'entries'),0,'other household list isolated');
select is(jsonb_array_length(pg_temp.personal_read()->'accounts'),0,'other household accounts isolated');
reset role;
delete from public.household_members where user_id='a2100000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','a2100000-0000-4000-8000-000000000001',true);
select throws_ok($$select pg_temp.personal_read()$$,'42501',null,'removed actor loses RPC access');
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$select pg_temp.personal_read()$$,'28000',null,'missing identity rejected');
reset role;
set local role anon;
select throws_ok($$select public.read_personal_finance('{"month":"2026-11","offset":0,"kind":"all","search":""}')$$,'42501',null,'anonymous access revoked');
reset role;
select ok(exists(select 1 from pg_proc p cross join lateral unnest(p.proconfig) setting where p.oid='public.execute_finance_command(uuid,jsonb,text)'::regprocedure and setting='TimeZone=America/Bahia'),'implicit legacy correction date uses household timezone');
select * from finish();
rollback;
