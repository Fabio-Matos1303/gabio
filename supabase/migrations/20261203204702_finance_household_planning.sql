-- Household forecasts are separate from the immutable expense ledger.
create table public.finance_household_plans (
  id uuid primary key default extensions.gen_random_uuid(),
  household_id uuid not null references public.households(id),
  created_by uuid not null references public.profiles(id),
  description text not null check(char_length(trim(description)) between 1 and 500),
  amount_minor bigint not null check(amount_minor between 1 and 99999999999),
  due_on date not null check(due_on between '2000-01-01' and '2100-12-31'),
  cadence text not null check(cadence in ('once','monthly','installments')),
  installment_count integer not null check(installment_count between 1 and 120),
  category_id uuid,
  version integer not null default 1 check(version between 1 and 2147483645),
  is_archived boolean not null default false,
  unique(id,household_id),
  foreign key(category_id,household_id) references public.finance_categories(id,household_id),
  check(case when cadence='installments' then installment_count>=2 and amount_minor>=installment_count else installment_count=1 end)
);
create index household_plans_month on public.finance_household_plans(household_id,due_on) where not is_archived;
create table public.finance_plan_payments (
  plan_id uuid not null,
  household_id uuid not null references public.households(id),
  due_on date not null,
  event_id uuid not null unique references public.finance_shared_events(id),
  primary key(plan_id,due_on),
  foreign key(plan_id,household_id) references public.finance_household_plans(id,household_id)
);
create index plan_payments_household on public.finance_plan_payments(household_id);
create table public.finance_household_budgets (
  household_id uuid not null references public.households(id),
  month date not null check(extract(day from month)=1),
  amount_minor bigint not null check(amount_minor between 1 and 99999999999),
  version integer not null check(version between 1 and 2147483645),
  primary key(household_id,month)
);
create table app_private.finance_planning_proposals (
  id uuid primary key default extensions.gen_random_uuid(), actor_id uuid not null references public.profiles(id),
  household_id uuid not null references public.households(id), command_id uuid not null,
  command jsonb not null, command_hash text not null, review jsonb not null,
  expires_at timestamptz not null default now()+interval '10 minutes', consumed_at timestamptz
);
create index planning_proposals_actor on app_private.finance_planning_proposals(actor_id,expires_at);
create table app_private.finance_planning_receipts (
  actor_id uuid not null references public.profiles(id), command_id uuid not null,
  household_id uuid not null references public.households(id), command_hash text not null,
  response jsonb not null, primary key(actor_id,command_id)
);
alter table public.finance_household_plans enable row level security;
alter table public.finance_plan_payments enable row level security;
alter table public.finance_household_budgets enable row level security;
alter table app_private.finance_planning_proposals enable row level security;
alter table app_private.finance_planning_receipts enable row level security;
create policy household_plans_read on public.finance_household_plans for select to authenticated using (public.is_household_member(household_id));
create policy plan_payments_read on public.finance_plan_payments for select to authenticated using (public.is_household_member(household_id));
create policy household_budgets_read on public.finance_household_budgets for select to authenticated using (public.is_household_member(household_id));
revoke all on public.finance_household_plans,public.finance_plan_payments,public.finance_household_budgets from public,anon,authenticated;
grant select on public.finance_household_plans,public.finance_plan_payments,public.finance_household_budgets to authenticated;
revoke all on app_private.finance_planning_proposals,app_private.finance_planning_receipts from public,anon,authenticated;

-- Offset is computed from the anchor month, preserving dates such as Jan 31 -> Feb 28 -> Mar 31.
create function app_private.finance_planned_month(h uuid, month_start date)
returns table(plan_id uuid,version integer,description text,amount_minor bigint,due_on date,cadence text,installment integer,installment_count integer,category_id uuid,event_id uuid)
language sql stable security definer set search_path='' as $$
  with candidates as (
    select p.*, ((extract(year from month_start)::int-extract(year from p.due_on)::int)*12
      +extract(month from month_start)::int-extract(month from p.due_on)::int) n
    from public.finance_household_plans p where p.household_id=h and not p.is_archived
  ), occurrences as (
    select p.*, (p.due_on+make_interval(months=>p.n))::date occurrence_day from candidates p
    where n>=0 and ((cadence='once' and n=0) or cadence='monthly' or (cadence='installments' and n<installment_count))
  )
  select p.id,p.version,p.description,
    case when p.cadence='installments' then p.amount_minor/p.installment_count+case when p.n<p.amount_minor%p.installment_count then 1 else 0 end else p.amount_minor end,
    p.occurrence_day,p.cadence,case when p.cadence='installments' then p.n+1 else null end,p.installment_count,p.category_id,pay.event_id
  from occurrences p left join public.finance_plan_payments pay on pay.plan_id=p.id and pay.household_id=h and pay.due_on=p.occurrence_day
  order by p.occurrence_day,p.id;
$$;

create function public.read_finance_planning(query jsonb)
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='5s' as $$
declare h uuid:=app_private.sharing_household(); m date; base jsonb; items jsonb; planned bigint; b public.finance_household_budgets%rowtype;
begin
  if not app_private.sharing_keys(query,array['month']) or jsonb_typeof(query->'month') is distinct from 'string'
    or query->>'month' !~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$' then raise exception 'validation_error' using errcode='22023';end if;
  m:=((query->>'month')||'-01')::date;
  base:=public.read_finance_sharing(jsonb_build_object('month',query->>'month','offset',0));
  select * into b from public.finance_household_budgets where household_id=h and month=m;
  select coalesce(jsonb_agg(jsonb_build_object('planId',p.plan_id,'version',p.version,'description',p.description,'amountMinor',p.amount_minor::text,
    'dueOn',p.due_on,'cadence',p.cadence,'installment',p.installment,'count',p.installment_count,'categoryId',p.category_id,'eventId',p.event_id) order by p.due_on,p.plan_id),'[]'),
    coalesce(sum(p.amount_minor) filter(where p.event_id is null),0)
    into items,planned from app_private.finance_planned_month(h,m) p;
  return jsonb_build_object('schemaVersion',1,'month',query->>'month','budgetMinor',b.amount_minor::text,'budgetVersion',coalesce(b.version,0),
    'realizedMinor',base->>'expenseMinor','plannedMinor',planned::text,'members',base->'members','categories',base->'categories','items',items);
end $$;

create function app_private.finance_planning_review(command jsonb,h uuid,actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p jsonb:=command->'payload'; op text:=command->>'type'; plan public.finance_household_plans%rowtype;
  occurrence record; expected integer:=0; description text; amount bigint:=0; day date; shared jsonb:=null; shared_command jsonb; m date;
begin
  if not app_private.sharing_keys(command,array['schemaVersion','commandId','type','payload']) or command->'schemaVersion' is distinct from '1'::jsonb
    or jsonb_typeof(command->'commandId') is distinct from 'string' or jsonb_typeof(command->'type') is distinct from 'string'
    then raise exception 'validation_error' using errcode='22023';end if;
  perform (command->>'commandId')::uuid;
  if op='create_plan' then
    if not app_private.sharing_keys(p,array['description','amountMinor','dueOn','cadence','count','categoryId'])
      or jsonb_typeof(p->'description') is distinct from 'string' or char_length(trim(p->>'description')) not between 1 and 500
      or jsonb_typeof(p->'cadence') is distinct from 'string' or p->>'cadence' not in ('once','monthly','installments')
      or jsonb_typeof(p->'count') is distinct from 'number' or p->>'count' !~ '^[1-9][0-9]{0,2}$'
      or jsonb_typeof(p->'dueOn') is distinct from 'string'
      or p->>'dueOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or (p->'categoryId'<>'null'::jsonb and jsonb_typeof(p->'categoryId') is distinct from 'string')
      then raise exception 'validation_error' using errcode='22023';end if;
    if (p->>'count')::int>120 or (case when p->>'cadence'='installments' then (p->>'count')::int<2 else (p->>'count')::int<>1 end)
      then raise exception 'validation_error' using errcode='22023';end if;
    if (select count(*) from public.finance_household_plans where household_id=h and not is_archived)>=500 then raise exception 'planning_limit' using errcode='22023';end if;
    day:=(p->>'dueOn')::date; description:=trim(p->>'description');
    if p->'categoryId'<>'null'::jsonb and not exists(select 1 from public.finance_categories where id=(p->>'categoryId')::uuid and household_id=h and visibility='household' and not is_archived and kind in ('expense','both')) then raise exception 'not_available' using errcode='42501';end if;
  elsif op='set_household_budget' then
    if not app_private.sharing_keys(p,array['month','amountMinor','expectedVersion']) or jsonb_typeof(p->'month') is distinct from 'string'
      or p->>'month' !~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$' then raise exception 'validation_error' using errcode='22023';end if;
    m:=((p->>'month')||'-01')::date;
    select coalesce((select version from public.finance_household_budgets where household_id=h and month=m),0) into expected;
    description:='Orçamento da casa · '||(p->>'month'); day:=m;
  elsif op in ('archive_plan','pay_plan') then
    if (op='archive_plan' and not app_private.sharing_keys(p,array['planId','expectedVersion']))
      or (op='pay_plan' and not app_private.sharing_keys(p,array['planId','expectedVersion','dueOn','occurredOn','amountMinor','splitMethod','members']))
      or jsonb_typeof(p->'planId') is distinct from 'string' then raise exception 'validation_error' using errcode='22023';end if;
    select * into plan from public.finance_household_plans where id=(p->>'planId')::uuid and household_id=h and not is_archived;
    if plan.id is null then raise exception 'not_available' using errcode='42501';end if;
    expected:=plan.version; description:=plan.description; amount:=plan.amount_minor;
    if op='pay_plan' then
      if jsonb_typeof(p->'dueOn') is distinct from 'string' or jsonb_typeof(p->'occurredOn') is distinct from 'string'
        or p->>'dueOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p->>'occurredOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'validation_error' using errcode='22023';end if;
      day:=(p->>'dueOn')::date;
      select * into occurrence from app_private.finance_planned_month(h,date_trunc('month',day)::date) where plan_id=plan.id and due_on=day;
      if not found or occurrence.event_id is not null then raise exception 'stale_review' using errcode='40001';end if;
      shared_command:=jsonb_build_object('schemaVersion',2,'commandId',command->>'commandId','type','create_shared_expense','payload',
        jsonb_build_object('description',description,'amountMinor',p->>'amountMinor','currencyCode','BRL','occurredOn',p->>'occurredOn',
          'categoryId',case when exists(select 1 from public.finance_categories where id=plan.category_id and household_id=h and visibility='household' and not is_archived and kind in ('expense','both')) then plan.category_id else null end,'splitMethod',p->>'splitMethod','members',p->'members'));
      shared:=app_private.validate_sharing_command(shared_command,h,actor);
    end if;
  else raise exception 'validation_error' using errcode='22023';end if;
  if op<>'create_plan' then
    if jsonb_typeof(p->'expectedVersion') is distinct from 'number' or p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,9})$' then raise exception 'validation_error' using errcode='22023';end if;
    if (p->>'expectedVersion')::bigint<>expected or expected>=2147483645 then raise exception 'stale_review' using errcode='40001';end if;
  end if;
  if op<>'archive_plan' then
    if jsonb_typeof(p->'amountMinor') is distinct from 'string' or p->>'amountMinor' !~ '^[1-9][0-9]{0,10}$' then raise exception 'validation_error' using errcode='22023';end if;
    amount:=(p->>'amountMinor')::bigint;
    if op='create_plan' and p->>'cadence'='installments' and amount<(p->>'count')::int then raise exception 'validation_error' using errcode='22023';end if;
  end if;
  if day is not null and day not between '2000-01-01' and '2100-12-31' then raise exception 'validation_error' using errcode='22023';end if;
  return jsonb_build_object('operation',op,'description',description,'amountMinor',amount::text,'dueOn',day,'expectedVersion',expected,'sharing',shared,
    'cadence',case when op='create_plan' then p->>'cadence' else plan.cadence end,
    'count',case when op='create_plan' then (p->>'count')::int else plan.installment_count end,
    'categoryName',(select name from public.finance_categories where id=case when op='create_plan' then (p->>'categoryId')::uuid else plan.category_id end and household_id=h and visibility='household'));
exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then raise exception 'validation_error' using errcode='22023';
end $$;

create function public.prepare_finance_planning(command jsonb)
returns jsonb language plpgsql security definer set search_path='' set statement_timeout='5s' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); r jsonb; q app_private.finance_planning_proposals%rowtype;
begin
  insert into app_private.finance_sharing_revisions(household_id) values(h) on conflict do nothing;
  perform 1 from app_private.finance_sharing_revisions where household_id=h for update;
  if (select count(*) from app_private.finance_planning_proposals where actor_id=actor and consumed_at is null and expires_at>now())>=50 then raise exception 'proposal_limit' using errcode='22023';end if;
  r:=app_private.finance_planning_review(command,h,actor);
  insert into app_private.finance_planning_proposals(actor_id,household_id,command_id,command,command_hash,review)
    values(actor,h,(command->>'commandId')::uuid,command,encode(extensions.digest(command::text,'sha256'),'hex'),r) returning * into q;
  return jsonb_build_object('schemaVersion',1,'proposalId',q.id,'commandId',q.command_id,'commandHash',q.command_hash,'expiresAt',q.expires_at,'review',r);
end $$;

create function public.confirm_finance_planning(command_id uuid,proposal_id uuid,confirmation_hash text)
returns jsonb language plpgsql security definer set search_path='' set statement_timeout='5s' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); q app_private.finance_planning_proposals%rowtype;
  receipt app_private.finance_planning_receipts%rowtype; r jsonb; p jsonb; op text; resource_id uuid; result jsonb; shared jsonb; paid jsonb; plan public.finance_household_plans%rowtype;
begin
  perform 1 from app_private.finance_sharing_revisions where household_id=h for update;
  perform 1 from public.household_members where household_id=h order by user_id for share;
  if app_private.sharing_household() is distinct from h then raise exception 'not_available' using errcode='42501';end if;
  select * into q from app_private.finance_planning_proposals where id=proposal_id and actor_id=actor and household_id=h for update;
  if q.id is null or q.command_id is distinct from command_id or q.command_hash is distinct from confirmation_hash
    or encode(extensions.digest(q.command::text,'sha256'),'hex') is distinct from confirmation_hash then raise exception 'not_available' using errcode='42501';end if;
  select * into receipt from app_private.finance_planning_receipts r where r.actor_id=actor and r.command_id=confirm_finance_planning.command_id;
  if found then
    if receipt.household_id<>h or receipt.command_hash<>confirmation_hash then raise exception 'idempotency_conflict' using errcode='22023';end if;
    return jsonb_set(receipt.response,'{replayed}','true'::jsonb);
  end if;
  if q.consumed_at is not null then raise exception 'idempotency_conflict' using errcode='22023';end if;
  if q.expires_at<=now() then raise exception 'proposal_expired' using errcode='22023';end if;
  -- Keep the category used in the reviewed payment stable until its nested ledger commit.
  perform 1 from public.finance_categories c where c.household_id=h and c.id=case
    when q.command->>'type'='create_plan' then (q.command#>>'{payload,categoryId}')::uuid
    when q.command->>'type'='pay_plan' then (select p.category_id from public.finance_household_plans p where p.id=(q.command#>>'{payload,planId}')::uuid and p.household_id=h)
    else null end for share;
  r:=app_private.finance_planning_review(q.command,h,actor);
  if r is distinct from q.review then raise exception 'stale_review' using errcode='40001';end if;
  p:=q.command->'payload'; op:=q.command->>'type';
  if op='create_plan' then
    insert into public.finance_household_plans(household_id,created_by,description,amount_minor,due_on,cadence,installment_count,category_id)
      values(h,actor,trim(p->>'description'),(p->>'amountMinor')::bigint,(p->>'dueOn')::date,p->>'cadence',(p->>'count')::int,(p->>'categoryId')::uuid) returning finance_household_plans.id into resource_id;
  elsif op='set_household_budget' then
    insert into public.finance_household_budgets(household_id,month,amount_minor,version) values(h,((p->>'month')||'-01')::date,(p->>'amountMinor')::bigint,(p->>'expectedVersion')::int+1)
      on conflict(household_id,month) do update set amount_minor=excluded.amount_minor,version=excluded.version;
  elsif op='archive_plan' then
    resource_id:=(p->>'planId')::uuid;
    update public.finance_household_plans set is_archived=true,version=version+1 where finance_household_plans.id=resource_id and household_id=h;
  else
    select * into plan from public.finance_household_plans where finance_household_plans.id=(p->>'planId')::uuid and household_id=h;
    shared:=public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',command_id,'type','create_shared_expense','payload',
      jsonb_build_object('description',plan.description,'amountMinor',p->>'amountMinor','currencyCode','BRL','occurredOn',p->>'occurredOn',
      'categoryId',case when exists(select 1 from public.finance_categories where id=plan.category_id and household_id=h and visibility='household' and not is_archived and kind in ('expense','both')) then plan.category_id else null end,'splitMethod',p->>'splitMethod','members',p->'members')));
    paid:=public.confirm_finance_sharing(command_id,(shared->>'proposalId')::uuid,shared->>'commandHash');
    resource_id:=(paid->>'eventId')::uuid;
    insert into public.finance_plan_payments(plan_id,household_id,due_on,event_id) values(plan.id,h,(p->>'dueOn')::date,resource_id);
  end if;
  result:=jsonb_build_object('schemaVersion',1,'commandId',command_id,'commandHash',confirmation_hash,'replayed',false,'resourceId',resource_id);
  insert into app_private.finance_planning_receipts values(actor,command_id,h,confirmation_hash,result);
  update app_private.finance_planning_proposals set consumed_at=now() where finance_planning_proposals.id=q.id;
  insert into public.audit_log(household_id,actor_user_id,action,resource_type,resource_id,metadata)
    values(h,actor,'finance.'||op,case when op='pay_plan' then 'shared_event' when op='set_household_budget' then 'household_budget' else 'household_plan' end,resource_id,
      jsonb_build_object('command_id',command_id,'plan_id',p->>'planId','due_on',p->>'dueOn','month',p->>'month'));
  return result;
end $$;

revoke all on function app_private.finance_planned_month(uuid,date),app_private.finance_planning_review(jsonb,uuid,uuid) from public,anon,authenticated;
revoke all on function public.read_finance_planning(jsonb),public.prepare_finance_planning(jsonb),public.confirm_finance_planning(uuid,uuid,text) from public,anon;
grant execute on function public.read_finance_planning(jsonb),public.prepare_finance_planning(jsonb),public.confirm_finance_planning(uuid,uuid,text) to authenticated;
