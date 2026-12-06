begin;
set local timezone='America/Bahia';
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('d1100000-0000-4000-8000-000000000001','planning-a@example.test','{"display_name":"Pessoa A"}'),
 ('d1100000-0000-4000-8000-000000000002','planning-b@example.test','{"display_name":"Pessoa B"}'),
 ('d1100000-0000-4000-8000-000000000003','planning-c@example.test','{"display_name":"Pessoa C"}');
insert into public.households(id,name,created_by) values
 ('d1200000-0000-4000-8000-000000000001','Casa sintética','d1100000-0000-4000-8000-000000000001'),
 ('d1200000-0000-4000-8000-000000000002','Outra casa sintética','d1100000-0000-4000-8000-000000000003');
insert into public.household_members(household_id,user_id,role) values
 ('d1200000-0000-4000-8000-000000000001','d1100000-0000-4000-8000-000000000001','owner'),
 ('d1200000-0000-4000-8000-000000000001','d1100000-0000-4000-8000-000000000002','member'),
 ('d1200000-0000-4000-8000-000000000002','d1100000-0000-4000-8000-000000000003','owner');
insert into public.finance_categories(id,household_id,created_by,owner_user_id,visibility,name,kind) values
 ('d1300000-0000-4000-8000-000000000001','d1200000-0000-4000-8000-000000000001','d1100000-0000-4000-8000-000000000002','d1100000-0000-4000-8000-000000000002','private','PRIVATE SENTINEL','expense'),
 ('d1300000-0000-4000-8000-000000000002','d1200000-0000-4000-8000-000000000001','d1100000-0000-4000-8000-000000000001',null,'household','Categoria sintética','expense');
create temp table planning_results(label text primary key,data jsonb);
grant all on planning_results to authenticated;
create function pg_temp.prepare(op text,p jsonb) returns jsonb language sql as $$
 select public.prepare_finance_planning(jsonb_build_object('schemaVersion',1,'commandId',extensions.gen_random_uuid(),'type',op,'payload',p))
$$;
create function pg_temp.confirm(p jsonb) returns jsonb language sql as $$
 select public.confirm_finance_planning((p->>'commandId')::uuid,(p->>'proposalId')::uuid,p->>'commandHash')
$$;
create function pg_temp.create_plan(p jsonb default '{}') returns jsonb language sql as $$
 select pg_temp.prepare('create_plan',jsonb_build_object('description','Conta sintética','amountMinor','10001','dueOn','2026-01-31','cadence','once','count',1,'categoryId',null)||p)
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','d1100000-0000-4000-8000-000000000001',true);
select is(public.read_finance_planning('{"month":"2026-01"}')->>'plannedMinor','0','empty plan is zero');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'budgetMinor',null,'no invented budget');
insert into planning_results values('once',pg_temp.create_plan());
select is(jsonb_array_length(public.read_finance_planning('{"month":"2026-01"}')->'items'),0,'prepare does not create forecast');
insert into planning_results values('once-receipt',(select pg_temp.confirm(data) from planning_results where label='once'));
select is((select pg_temp.confirm(data)->>'replayed' from planning_results where label='once'),'true','replay is idempotent');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'plannedMinor','10001','confirmed forecast is visible');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'realizedMinor','0','forecast does not become expense');
select is(public.read_finance_sharing('{"month":"2026-01","offset":0}')->>'creditMinor','0','forecast does not alter debt');
insert into planning_results values('monthly',pg_temp.create_plan('{"cadence":"monthly","amountMinor":"20000"}'));
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='monthly'$$,'monthly forecast confirmed');
select is(public.read_finance_planning('{"month":"2026-02"}')#>>'{items,0,dueOn}','2026-02-28','month end clamps in February');
select is(public.read_finance_planning('{"month":"2026-03"}')#>>'{items,0,dueOn}','2026-03-31','original anchor preserved in March');
insert into planning_results values('installments',pg_temp.create_plan('{"cadence":"installments","count":3,"dueOn":"2026-04-15","amountMinor":"10001"}'));
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='installments'$$,'installment forecast confirmed');
select is((select sum((v->>'amountMinor')::bigint)::text from jsonb_array_elements(public.read_finance_planning('{"month":"2026-04"}')->'items') v where v->>'cadence'='installments'),'3334','first installment includes remainder');
select is((select sum((v->>'amountMinor')::bigint)::text from jsonb_array_elements(public.read_finance_planning('{"month":"2026-06"}')->'items') v where v->>'cadence'='installments'),'3333','last installment preserves cents');
select is((select count(*)::int from jsonb_array_elements(public.read_finance_planning('{"month":"2026-07"}')->'items') v where v->>'cadence'='installments'),0,'installments stop at count');
insert into planning_results values('budget',pg_temp.prepare('set_household_budget','{"month":"2026-01","amountMinor":"50000","expectedVersion":0}'));
insert into planning_results values('budget-race',pg_temp.prepare('set_household_budget','{"month":"2026-01","amountMinor":"60000","expectedVersion":0}'));
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='budget'$$,'budget confirmed');
select throws_ok($$select pg_temp.confirm(data) from planning_results where label='budget-race'$$,'40001',null,'stale budget rejected');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'budgetMinor','50000','monthly budget stored');
insert into planning_results values('pay',pg_temp.prepare('pay_plan',jsonb_build_object('planId',(select data->>'resourceId' from planning_results where label='once-receipt'),'expectedVersion',1,'dueOn','2026-01-31','occurredOn','2026-01-31','amountMinor','10001','splitMethod','equal','members',jsonb_build_array(jsonb_build_object('userId','d1100000-0000-4000-8000-000000000001','value','1'),jsonb_build_object('userId','d1100000-0000-4000-8000-000000000002','value','1')))));
insert into planning_results values('pay-race',pg_temp.prepare('pay_plan',jsonb_build_object('planId',(select data->>'resourceId' from planning_results where label='once-receipt'),'expectedVersion',1,'dueOn','2026-01-31','occurredOn','2026-01-31','amountMinor','10001','splitMethod','equal','members',jsonb_build_array(jsonb_build_object('userId','d1100000-0000-4000-8000-000000000001','value','1'),jsonb_build_object('userId','d1100000-0000-4000-8000-000000000002','value','1')))));
select throws_ok($$select public.confirm_finance_planning((data->>'commandId')::uuid,(data->>'proposalId')::uuid,repeat('0',64)) from planning_results where label='pay'$$,'42501',null,'hash tampering rejected');
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='pay'$$,'payment commits forecast link and shared expense');
select is((select pg_temp.confirm(data)->>'replayed' from planning_results where label='pay'),'true','payment replay does not duplicate expense');
select throws_ok($$select pg_temp.confirm(data) from planning_results where label='pay-race'$$,'40001',null,'two payments cannot claim one occurrence');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'realizedMinor','10001','paid expense counted once');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'plannedMinor','20000','paid occurrence removed from pending total');
select is(public.read_finance_sharing('{"month":"2026-01","offset":0}')->>'creditMinor','5000','payment affects exact shared credit');
select throws_ok($$select * from app_private.finance_planning_proposals$$,'42501',null,'proposals not directly accessible');
select throws_ok($$insert into public.finance_household_budgets values('d1200000-0000-4000-8000-000000000001','2026-12-01',100,1)$$,'42501',null,'direct mutations forbidden');
select throws_ok($$select pg_temp.create_plan('{"categoryId":"d1300000-0000-4000-8000-000000000001"}')$$,'42501',null,'private category rejected');
select throws_ok($$select pg_temp.create_plan('{"amountMinor":"0"}')$$,'22023',null,'zero amount rejected');
select throws_ok($$select pg_temp.create_plan('{"amountMinor":"1","cadence":"installments","count":2}')$$,'22023',null,'zero installments rejected');
select throws_ok($$select pg_temp.create_plan('{"dueOn":"2026-02-30"}')$$,'22023',null,'invalid calendar date rejected');
select throws_ok($$select pg_temp.create_plan('{"dueOn":"today"}')$$,'22023',null,'relative date rejected');
select throws_ok($$select pg_temp.create_plan('{"dueOn":"2026-1-1"}')$$,'22023',null,'non ISO date rejected');
select throws_ok($$select pg_temp.create_plan('{"ownerUserId":"d1100000-0000-4000-8000-000000000002"}')$$,'22023',null,'unknown identity field rejected');
select throws_ok($$select public.read_finance_planning('{"month":"2026-01","householdId":"d1200000-0000-4000-8000-000000000002"}')$$,'22023',null,'caller cannot choose household');
select is((select count(*)::int from public.finance_household_plans),3,'member can read own household plans');
insert into planning_results values('categorized',pg_temp.create_plan('{"categoryId":"d1300000-0000-4000-8000-000000000002","dueOn":"2026-01-05"}'));
insert into planning_results values('categorized-receipt',(select pg_temp.confirm(data) from planning_results where label='categorized'));
reset role;
update public.finance_categories set is_archived=true,version=version+1 where id='d1300000-0000-4000-8000-000000000002';
update app_private.finance_planning_proposals set expires_at=now()-interval '1 minute' where id=(select (data->>'proposalId')::uuid from planning_results where label='once');
set local role authenticated;
insert into planning_results values('archived-category-pay',pg_temp.prepare('pay_plan',jsonb_build_object('planId',(select data->>'resourceId' from planning_results where label='categorized-receipt'),'expectedVersion',1,'dueOn','2026-01-05','occurredOn','2026-01-05','amountMinor','10001','splitMethod','equal','members',jsonb_build_array(jsonb_build_object('userId','d1100000-0000-4000-8000-000000000001','value','1'),jsonb_build_object('userId','d1100000-0000-4000-8000-000000000002','value','1')))));
select is((select data#>>'{review,sharing,categoryName}' from planning_results where label='archived-category-pay'),null,'payment review shows no archived category');
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='archived-category-pay'$$,'archived category does not prevent payment');
select is((select pg_temp.confirm(data)->>'replayed' from planning_results where label='once'),'true','consumed receipt replays even after proposal expiry');
insert into planning_results values('archive',pg_temp.prepare('archive_plan',jsonb_build_object('planId',(select data->>'resourceId' from planning_results where label='categorized-receipt'),'expectedVersion',1)));
select lives_ok($$select pg_temp.confirm(data) from planning_results where label='archive'$$,'forecast can be closed without deleting payment');
select is((select count(*)::int from public.finance_plan_payments),2,'closing forecast preserves payment links');
select set_config('request.jwt.claim.sub','d1100000-0000-4000-8000-000000000002',true);
select is((select count(*)::int from public.finance_household_plans),4,'second household member can read plans');
select set_config('request.jwt.claim.sub','d1100000-0000-4000-8000-000000000003',true);
select is((select count(*)::int from public.finance_household_plans),0,'other household blocked by RLS');
select is((select count(*)::int from public.finance_plan_payments),0,'payment links isolated by RLS');
select is((select count(*)::int from public.finance_household_budgets),0,'budgets isolated by RLS');
select throws_ok($$select pg_temp.confirm(data) from planning_results where label='pay'$$,'42501',null,'foreign actor cannot replay confirmation');
select is(public.read_finance_planning('{"month":"2026-01"}')->>'plannedMinor','0','RPC isolates other household');
set local role anon;
select throws_ok($$select public.read_finance_planning('{"month":"2026-01"}')$$,'42501',null,'anonymous read forbidden');
reset role;
select * from finish();
rollback;
