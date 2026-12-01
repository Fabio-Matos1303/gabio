-- Read-only projection: private transactions owned by the actor plus own shared shares.
create function public.read_personal_finance(query jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  h uuid:=app_private.sharing_household(); actor uuid:=auth.uid();
  month_start date; month_end date; today date:=(now() at time zone 'America/Bahia')::date;
  page_offset integer; requested_kind text; search_text text; result jsonb;
begin
  if not app_private.sharing_keys(query,array['month','offset','kind','search'])
    or jsonb_typeof(query->'month') is distinct from 'string' or query->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or jsonb_typeof(query->'offset') is distinct from 'number' or query->>'offset' !~ '^(0|[1-9][0-9]{0,5})$'
    or jsonb_typeof(query->'kind') is distinct from 'string' or query->>'kind' not in ('all','income','expense')
    or jsonb_typeof(query->'search') is distinct from 'string' or char_length(query->>'search')>120
  then raise exception 'validation_error' using errcode='22023'; end if;
  month_start:=((query->>'month')||'-01')::date; month_end:=(month_start+interval '1 month')::date;
  page_offset:=(query->>'offset')::integer; requested_kind:=query->>'kind'; search_text:=trim(query->>'search');
  if page_offset>100000 then raise exception 'validation_error' using errcode='22023'; end if;

  with personal as materialized (
    select t.id,'personal'::text as source,t.description,
      coalesce(original.direction,t.direction)::text as kind,
      t.amount_minor,case when t.reversal_of_id is null then t.amount_minor else -t.amount_minor end as effect_minor,
      greatest(t.occurred_on,coalesce(original.occurred_on,t.occurred_on)) as occurred_on,
      t.occurred_on as recorded_on,c.name as category_name,t.account_id,a.name as account_name,t.reversal_of_id,
      exists(select 1 from public.transactions r where r.reversal_of_id=t.id and r.household_id=h and r.owner_user_id=actor and r.visibility='private') as reversed
    from public.transactions t
    join public.financial_accounts a on a.id=t.account_id and a.household_id=h and a.owner_user_id=actor and a.visibility='private'
    left join public.transactions original on original.id=t.reversal_of_id and original.household_id=h
      and original.owner_user_id=actor and original.visibility='private' and original.account_id=t.account_id
    left join public.finance_categories c on c.id=t.category_id and c.household_id=h and (c.visibility='household' or c.owner_user_id=actor)
    where t.household_id=h and t.owner_user_id=actor and t.visibility='private' and t.currency_code='BRL'
      and (t.reversal_of_id is null or original.id is not null)
  ), shared as materialized (
    select e.id,'shared'::text as source,e.description,'expense'::text as kind,
      s.amount_minor,case when e.reversal_of_id is null then s.amount_minor else -s.amount_minor end as effect_minor,
      e.occurred_on,e.occurred_on as recorded_on,c.name as category_name,null::uuid as account_id,null::text as account_name,e.reversal_of_id,
      exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id and r.household_id=h) as reversed
    from public.finance_shared_events e join public.finance_shared_shares s on s.event_id=e.id and s.household_id=h and s.user_id=actor
    left join public.finance_categories c on c.id=e.category_id and c.household_id=h and c.visibility='household'
    where e.household_id=h and e.kind='expense'
  ), combined as materialized (
    select * from personal union all select * from shared
  ), monthly as materialized (
    select * from combined where occurred_on>=month_start and occurred_on<month_end and occurred_on<=today
  ), filtered as materialized (
    select * from monthly where (requested_kind='all' or kind=requested_kind)
      and (search_text='' or strpos(lower(description),lower(search_text))>0)
  ), page as (
    select * from filtered order by occurred_on desc,id desc,source limit 30 offset page_offset
  ), accounts as materialized (
    select id,name from public.financial_accounts where household_id=h and owner_user_id=actor and visibility='private' and not is_archived order by name,id limit 500
  ), categories as materialized (
    select id,name,kind from public.finance_categories where household_id=h and (visibility='household' or owner_user_id=actor)
      and not is_archived order by name,id limit 500
  ), totals as (
    select coalesce(sum(effect_minor) filter(where kind='income'),0) as income,
      coalesce(sum(effect_minor) filter(where kind='expense' and source='personal'),0) as private_expense,
      coalesce(sum(effect_minor) filter(where source='shared'),0) as shared_expense from monthly
  ) select jsonb_build_object('schemaVersion',2,'actorUserId',actor,'month',query->>'month',
    'incomeMinor',totals.income::text,'privateExpenseMinor',totals.private_expense::text,'sharedExpenseMinor',totals.shared_expense::text,
    'expenseMinor',(totals.private_expense+totals.shared_expense)::text,'resultMinor',(totals.income-totals.private_expense-totals.shared_expense)::text,
    'creditMinor',app_private.sharing_credit(h,actor,today)::text,
    'snapshotToken',encode(extensions.digest(jsonb_build_object(
      'entries',coalesce((select jsonb_agg(to_jsonb(monthly) order by occurred_on desc,id desc,source) from monthly),'[]'),
      'accounts',coalesce((select jsonb_agg(to_jsonb(accounts) order by name,id) from accounts),'[]'),
      'categories',coalesce((select jsonb_agg(to_jsonb(categories) order by name,id) from categories),'[]'))::text,'sha256'),'hex'),
    'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'source',source,'description',description,'kind',kind,'amountMinor',amount_minor::text,
      'effectMinor',effect_minor::text,'occurredOn',occurred_on,'recordedOn',recorded_on,'categoryName',category_name,
      'accountId',account_id,'accountName',account_name,'reversalOfId',reversal_of_id,'reversed',reversed) order by occurred_on desc,id desc,source) from page),'[]'),
    'hasMore',exists(select 1 from filtered offset page_offset+30 limit 1),
    'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id) from accounts),'[]'),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'kind',kind) order by name,id) from categories),'[]')) into result from totals;
  return result;
exception when invalid_text_representation or datetime_field_overflow then
  raise exception 'validation_error' using errcode='22023';
end $$;
revoke all on function public.read_personal_finance(jsonb) from public,anon,authenticated;
grant execute on function public.read_personal_finance(jsonb) to authenticated;

create index transactions_personal_month on public.transactions(household_id,owner_user_id,occurred_on desc,id desc) where visibility='private';
