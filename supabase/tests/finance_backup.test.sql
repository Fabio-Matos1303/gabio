begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('b1100000-0000-4000-8000-000000000001','backup-a@example.test','{"display_name":"Pessoa A"}'),
 ('b1100000-0000-4000-8000-000000000002','backup-b@example.test','{"display_name":"Pessoa B"}'),
 ('b1100000-0000-4000-8000-000000000003','backup-c@example.test','{"display_name":"Pessoa C"}');
insert into public.households(id,name,created_by) values
 ('b1200000-0000-4000-8000-000000000001','Casa backup sintética','b1100000-0000-4000-8000-000000000001'),
 ('b1200000-0000-4000-8000-000000000002','Outra casa backup','b1100000-0000-4000-8000-000000000003');
insert into public.household_members(household_id,user_id,role) values
 ('b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001','owner'),
 ('b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000002','member'),
 ('b1200000-0000-4000-8000-000000000002','b1100000-0000-4000-8000-000000000003','owner');
insert into public.finance_categories(id,household_id,created_by,owner_user_id,visibility,name,kind) values
 ('b1300000-0000-4000-8000-000000000001','b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001',null,'household','Categoria sintética','expense'),
 ('b1300000-0000-4000-8000-000000000002','b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000002','b1100000-0000-4000-8000-000000000002','private','CATEGORIA PRIVADA SENTINELA','expense');
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,kind,description,amount_minor,occurred_on,category_id,split_method) values
 ('b1400000-0000-4000-8000-000000000001','b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001','expense','Compra sintética',99999999999,current_date,'b1300000-0000-4000-8000-000000000001','fixed');
insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor) values
 ('b1400000-0000-4000-8000-000000000001','b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001',50000000000),
 ('b1400000-0000-4000-8000-000000000001','b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000002',49999999999);
set local role authenticated;
select set_config('request.jwt.claim.sub','b1100000-0000-4000-8000-000000000001',true);
select is(public.export_shared_finance()->>'format','gabio.finance.shared','archive has explicit shared scope');
select is(public.export_shared_finance()->>'schemaVersion','2','archive version two');
select is(public.export_shared_finance()->>'householdId','b1200000-0000-4000-8000-000000000001','household derived from session');
select is(jsonb_array_length(public.export_shared_finance()->'events'),1,'own shared event exported');
select is(public.export_shared_finance()#>>'{events,0,amount_minor}','99999999999','large cents exact');
select is(jsonb_typeof(public.export_shared_finance()#>'{events,0,amount_minor}'),'string','cents serialized as text');
select is(jsonb_array_length(public.export_shared_finance()->'shares'),2,'both shares exported');
select is(jsonb_array_length(public.export_shared_finance()->'categories'),1,'private category omitted');
select ok(public.export_shared_finance()::text not like '%SENTINELA%','no private content');
select ok(not public.export_shared_finance() ?| array['accounts','cash','proposals','receipts','transactions'],'private and operational collections absent');
select is(jsonb_array_length(public.export_shared_finance()->'memberUserIds'),2,'current member references included');
select set_config('request.jwt.claim.sub','b1100000-0000-4000-8000-000000000002',true);
select is(jsonb_array_length(public.export_shared_finance()->'events'),1,'second member can export shared data');
select is(public.export_shared_finance()->>'exportedBy','b1100000-0000-4000-8000-000000000002','export actor derived');
select set_config('request.jwt.claim.sub','b1100000-0000-4000-8000-000000000003',true);
select is(jsonb_array_length(public.export_shared_finance()->'events'),0,'third party receives only own empty household');
select is(jsonb_array_length(public.export_shared_finance()->'categories'),0,'other household categories isolated');
reset role;
delete from public.household_members where user_id='b1100000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','b1100000-0000-4000-8000-000000000002',true);
select throws_ok($$select public.export_shared_finance()$$,'42501',null,'removed member denied');
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$select public.export_shared_finance()$$,'28000',null,'missing actor denied');
set local role anon;
select throws_ok($$select public.export_shared_finance()$$,'42501',null,'anonymous execute denied');
reset role;
-- Oversize input must fail, never produce a truncated backup.
insert into public.finance_shared_events(household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on)
select 'b1200000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000001','b1100000-0000-4000-8000-000000000002','settlement','Acerto sintético de limite',1,current_date from generate_series(1,10000);
set local role authenticated;
select set_config('request.jwt.claim.sub','b1100000-0000-4000-8000-000000000001',true);
select throws_ok($$select public.export_shared_finance()$$,'54000',null,'oversize archive rejected without partial result');
select * from finish();
rollback;
