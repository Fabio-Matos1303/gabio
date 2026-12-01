create table public.finance_cash_entries (
  id uuid primary key default extensions.gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  account_id uuid not null,
  event_id uuid not null,
  direction public.transaction_direction not null,
  amount_minor bigint not null check(amount_minor between 1 and 99999999999),
  occurred_on date not null,
  description text not null check(char_length(trim(description)) between 1 and 500),
  reversal_of_id uuid,
  created_at timestamptz not null default now(),
  unique(id,household_id,owner_user_id),
  foreign key(account_id,household_id) references public.financial_accounts(id,household_id) on delete restrict,
  foreign key(event_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict,
  foreign key(reversal_of_id,household_id,owner_user_id) references public.finance_cash_entries(id,household_id,owner_user_id) on delete restrict
);
create unique index cash_origin_owner on public.finance_cash_entries(event_id,owner_user_id) where reversal_of_id is null;
create unique index cash_one_reversal on public.finance_cash_entries(reversal_of_id) where reversal_of_id is not null;
create index cash_owner_month on public.finance_cash_entries(household_id,owner_user_id,occurred_on desc,id desc);
alter table public.finance_cash_entries enable row level security;
revoke all on public.finance_cash_entries from public,anon,authenticated;
grant select on public.finance_cash_entries to authenticated;
create policy cash_read_own on public.finance_cash_entries for select to authenticated using(
  owner_user_id=(select auth.uid()) and public.is_household_member(household_id)
  and exists(select 1 from public.financial_accounts a where a.id=account_id and a.household_id=finance_cash_entries.household_id and a.visibility='private' and a.owner_user_id=(select auth.uid()))
);
create trigger cash_immutable before update or delete on public.finance_cash_entries for each row execute function public.reject_finance_ledger_mutation();

create table public.finance_shared_replacements (
  original_event_id uuid primary key,
  replacement_event_id uuid not null unique,
  reversal_event_id uuid not null unique,
  household_id uuid not null references public.households(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key(original_event_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict,
  foreign key(replacement_event_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict,
  foreign key(reversal_event_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict,
  check(original_event_id<>replacement_event_id and original_event_id<>reversal_event_id and replacement_event_id<>reversal_event_id)
);
alter table public.finance_shared_replacements enable row level security;
revoke all on public.finance_shared_replacements from public,anon,authenticated;
grant select on public.finance_shared_replacements to authenticated;
create policy replacements_read on public.finance_shared_replacements for select to authenticated using(public.is_household_member(household_id));
create trigger replacements_immutable before update or delete on public.finance_shared_replacements for each row execute function public.reject_finance_ledger_mutation();

create table app_private.finance_amendment_proposals (
  id uuid primary key default extensions.gen_random_uuid(),actor_id uuid not null references public.profiles(id),
  household_id uuid not null references public.households(id),command_id uuid not null,command jsonb not null,
  command_hash text not null check(command_hash ~ '^[a-f0-9]{64}$'),revision bigint not null,review jsonb not null,
  expires_at timestamptz not null default now()+interval '10 minutes',consumed_at timestamptz
);
create index amendment_actor_expiry on app_private.finance_amendment_proposals(actor_id,expires_at);
create table app_private.finance_amendment_receipts (
  actor_id uuid not null references public.profiles(id),command_id uuid not null,household_id uuid not null references public.households(id),command_hash text not null,response jsonb not null,
  primary key(actor_id,command_id)
);
alter table app_private.finance_amendment_proposals enable row level security;
alter table app_private.finance_amendment_receipts enable row level security;
revoke all on app_private.finance_amendment_proposals,app_private.finance_amendment_receipts from public,anon,authenticated;

create function app_private.reverse_expense_cash()
returns trigger language plpgsql security definer set search_path='' as $$
declare c public.finance_cash_entries%rowtype; result_id uuid;
begin
  if new.kind='expense' and new.reversal_of_id is not null then
    select * into c from public.finance_cash_entries where event_id=new.reversal_of_id and owner_user_id=new.created_by and household_id=new.household_id and reversal_of_id is null;
    if found then
      insert into public.finance_cash_entries(household_id,owner_user_id,account_id,event_id,direction,amount_minor,occurred_on,description,reversal_of_id)
        values(c.household_id,c.owner_user_id,c.account_id,c.event_id,case c.direction when 'income' then 'expense'::public.transaction_direction else 'income'::public.transaction_direction end,c.amount_minor,new.occurred_on,'Estorno de pagamento da compra',c.id) returning id into result_id;
      insert into public.audit_log(household_id,actor_user_id,action,resource_type,resource_id,metadata)
        values(c.household_id,c.owner_user_id,'finance.cash_compensation','private_cash',result_id,'{}');
    end if;
  end if;
  return new;
end $$;
create trigger expense_cash_compensation after insert on public.finance_shared_events for each row execute function app_private.reverse_expense_cash();

create function app_private.validate_finance_amendment(command jsonb,h uuid,actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p jsonb; op text; target public.finance_shared_events%rowtype; cash public.finance_cash_entries%rowtype;
  review jsonb; reverse_review jsonb; before_credit bigint; after_credit bigint; amount bigint; day date;
  account_id uuid; account_name text; original_account_name text; direction text; text_description text; text_reason text;
begin
  if not app_private.sharing_keys(command,array['schemaVersion','commandId','type','payload']) or command->'schemaVersion' is distinct from '3'::jsonb
    or jsonb_typeof(command->'commandId') is distinct from 'string' or jsonb_typeof(command->'type') is distinct from 'string' then raise exception 'validation_error' using errcode='22023'; end if;
  perform (command->>'commandId')::uuid;
  op:=command->>'type';p:=command->'payload';before_credit:=app_private.sharing_credit(h,actor,(now() at time zone 'America/Bahia')::date);after_credit:=before_credit;
  if op='replace_shared_expense' then
    if not app_private.sharing_keys(p,array['eventId','reason','expense','paymentAccountId']) or jsonb_typeof(p->'eventId') is distinct from 'string'
      or jsonb_typeof(p->'reason') is distinct from 'string' or char_length(trim(p->>'reason')) not between 1 and 500
      or (p->'paymentAccountId'<>'null'::jsonb and jsonb_typeof(p->'paymentAccountId') is distinct from 'string') then raise exception 'validation_error' using errcode='22023'; end if;
    select * into target from public.finance_shared_events where id=(p->>'eventId')::uuid and household_id=h and created_by=actor and kind='expense';
    if not found then raise exception 'not_available' using errcode='42501'; end if;
    reverse_review:=app_private.validate_sharing_command(jsonb_build_object('schemaVersion',2,'commandId',command->>'commandId','type','reverse_shared_event','payload',jsonb_build_object('eventId',target.id,'reason',p->>'reason')),h,actor);
    review:=app_private.validate_sharing_command(jsonb_build_object('schemaVersion',2,'commandId',command->>'commandId','type','create_shared_expense','payload',p->'expense'),h,actor);
    amount:=(review->>'amountMinor')::bigint;day:=(review->>'occurredOn')::date;text_description:=review->>'description';text_reason:=trim(p->>'reason');
    after_credit:=(review->>'creditAfterMinor')::bigint+(reverse_review->>'creditAfterMinor')::bigint-before_credit;
    account_id:=(p->>'paymentAccountId')::uuid;
    select a.name into original_account_name from public.finance_cash_entries c join public.financial_accounts a on a.id=c.account_id and a.household_id=h and a.owner_user_id=actor and a.visibility='private'
      where c.event_id=target.id and c.household_id=h and c.owner_user_id=actor and c.reversal_of_id is null;
    direction:=case when account_id is not null then 'expense' else null end;
  elsif op='link_own_cash_payment' then
    if not app_private.sharing_keys(p,array['eventId','accountId']) or jsonb_typeof(p->'eventId') is distinct from 'string' or jsonb_typeof(p->'accountId') is distinct from 'string' then raise exception 'validation_error' using errcode='22023'; end if;
    select * into target from public.finance_shared_events e where e.id=(p->>'eventId')::uuid and e.household_id=h and e.reversal_of_id is null
      and (e.payer_user_id=actor or (e.kind='settlement' and e.to_user_id=actor)) and not exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id);
    if not found or exists(select 1 from public.finance_cash_entries where household_id=h and event_id=target.id and owner_user_id=actor) then raise exception 'not_available' using errcode='42501'; end if;
    account_id:=(p->>'accountId')::uuid;direction:=case when target.payer_user_id=actor then 'expense' else 'income' end;
    amount:=target.amount_minor;day:=target.occurred_on;text_description:=target.description;
  elsif op='reconcile_own_cash_payment' then
    if not app_private.sharing_keys(p,array['cashEntryId','reason']) or jsonb_typeof(p->'cashEntryId') is distinct from 'string' or jsonb_typeof(p->'reason') is distinct from 'string' or char_length(trim(p->>'reason')) not between 1 and 500 then raise exception 'validation_error' using errcode='22023'; end if;
    select c.* into cash from public.finance_cash_entries c join public.finance_shared_events e on e.id=c.event_id and e.household_id=h and e.kind='settlement'
      join public.financial_accounts a on a.id=c.account_id and a.household_id=h and a.owner_user_id=actor and a.visibility='private'
      where c.id=(p->>'cashEntryId')::uuid and c.household_id=h and c.owner_user_id=actor and c.reversal_of_id is null
      and exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id)
      and not exists(select 1 from public.finance_cash_entries r where r.reversal_of_id=c.id);
    if not found then raise exception 'not_available' using errcode='42501'; end if;
    amount:=cash.amount_minor;day:=(now() at time zone 'America/Bahia')::date;text_description:='Conciliação do acerto estornado';text_reason:=trim(p->>'reason');
    direction:=case cash.direction when 'income' then 'expense' else 'income' end;
    select name into account_name from public.financial_accounts where id=cash.account_id and household_id=h and owner_user_id=actor and visibility='private' for share;
  else raise exception 'validation_error' using errcode='22023'; end if;
  if account_id is not null then
    select name into account_name from public.financial_accounts where id=account_id and household_id=h and owner_user_id=actor and visibility='private' and not is_archived and currency_code='BRL' for share;
    if not found then raise exception 'not_available' using errcode='42501'; end if;
  end if;
  return jsonb_build_object('operation',op,'description',text_description,'reason',text_reason,'amountMinor',amount::text,'originalAmountMinor',case when op='replace_shared_expense' then target.amount_minor::text else null end,
    'occurredOn',day,'accountName',account_name,'originalAccountName',original_account_name,'categoryName',review->>'categoryName','direction',direction,'shares',coalesce(review->'shares','[]'),
    'creditBeforeMinor',before_credit::text,'creditAfterMinor',after_credit::text);
exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then raise exception 'validation_error' using errcode='22023';
end $$;

create function public.prepare_finance_amendment(command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household();actor uuid:=auth.uid();rev bigint;review jsonb;q app_private.finance_amendment_proposals%rowtype;
begin
  insert into app_private.finance_sharing_revisions(household_id) values(h) on conflict do nothing;
  select revision into rev from app_private.finance_sharing_revisions where household_id=h for update;
  review:=app_private.validate_finance_amendment(command,h,actor);
  if (select count(*) from app_private.finance_amendment_proposals where actor_id=actor and consumed_at is null and expires_at>now())>=100 then raise exception 'temporarily_unavailable' using errcode='54000'; end if;
  insert into app_private.finance_amendment_proposals(actor_id,household_id,command_id,command,command_hash,revision,review)
    values(actor,h,(command->>'commandId')::uuid,command,encode(extensions.digest(command::text,'sha256'),'hex'),rev,review) returning * into q;
  return jsonb_build_object('schemaVersion',3,'proposalId',q.id,'commandId',q.command_id,'commandHash',q.command_hash,'expiresAt',q.expires_at,'review',review);
end $$;

create function public.confirm_finance_amendment(command_id uuid,proposal_id uuid,confirmation_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household();actor uuid:=auth.uid();rev bigint;q app_private.finance_amendment_proposals%rowtype;
  receipt app_private.finance_amendment_receipts%rowtype;p jsonb;review jsonb;op text;inner_proposal jsonb;inner_receipt jsonb;
  original public.finance_shared_events%rowtype;cash public.finance_cash_entries%rowtype;new_event uuid;reversal_event uuid;result_id uuid;result jsonb;
begin
  select revision into rev from app_private.finance_sharing_revisions where household_id=h for update;
  perform 1 from public.household_members where household_id=h order by user_id for share;
  if app_private.sharing_household() is distinct from h then raise exception 'not_available' using errcode='42501'; end if;
  select * into q from app_private.finance_amendment_proposals where id=proposal_id and actor_id=actor and household_id=h for update;
  if q.id is null or q.command_id is distinct from command_id or q.command_hash is distinct from confirmation_hash or encode(extensions.digest(q.command::text,'sha256'),'hex') is distinct from confirmation_hash then raise exception 'not_available' using errcode='42501'; end if;
  select * into receipt from app_private.finance_amendment_receipts r where r.actor_id=actor and r.command_id=confirm_finance_amendment.command_id;
  if found then
    if receipt.household_id<>h or receipt.command_hash<>confirmation_hash then raise exception 'idempotency_conflict' using errcode='22023'; end if;
    return jsonb_set(receipt.response,'{replayed}','true'::jsonb);
  end if;
  if q.consumed_at is not null then raise exception 'idempotency_conflict' using errcode='22023'; end if;
  if q.expires_at<=now() then raise exception 'proposal_expired' using errcode='22023'; end if;
  if q.revision<>rev then raise exception 'stale_review' using errcode='40001'; end if;
  review:=app_private.validate_finance_amendment(q.command,h,actor);
  if review<>q.review then raise exception 'stale_review' using errcode='40001'; end if;
  p:=q.command->'payload';op:=q.command->>'type';
  if op='replace_shared_expense' then
    inner_proposal:=public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','reverse_shared_event','payload',jsonb_build_object('eventId',p->>'eventId','reason',p->>'reason')));
    inner_receipt:=public.confirm_finance_sharing((inner_proposal->>'commandId')::uuid,(inner_proposal->>'proposalId')::uuid,inner_proposal->>'commandHash');reversal_event:=(inner_receipt->>'eventId')::uuid;
    inner_proposal:=public.prepare_finance_sharing(jsonb_build_object('schemaVersion',2,'commandId',extensions.gen_random_uuid(),'type','create_shared_expense','payload',p->'expense'));
    inner_receipt:=public.confirm_finance_sharing((inner_proposal->>'commandId')::uuid,(inner_proposal->>'proposalId')::uuid,inner_proposal->>'commandHash');new_event:=(inner_receipt->>'eventId')::uuid;
    insert into public.finance_shared_replacements(original_event_id,replacement_event_id,reversal_event_id,household_id,created_by) values((p->>'eventId')::uuid,new_event,reversal_event,h,actor);
    if p->'paymentAccountId'<>'null'::jsonb then
      insert into public.finance_cash_entries(household_id,owner_user_id,account_id,event_id,direction,amount_minor,occurred_on,description)
        values(h,actor,(p->>'paymentAccountId')::uuid,new_event,'expense',(review->>'amountMinor')::bigint,(review->>'occurredOn')::date,review->>'description');
    end if;
    result_id:=new_event;
  elsif op='link_own_cash_payment' then
    insert into public.finance_cash_entries(household_id,owner_user_id,account_id,event_id,direction,amount_minor,occurred_on,description)
      values(h,actor,(p->>'accountId')::uuid,(p->>'eventId')::uuid,(review->>'direction')::public.transaction_direction,(review->>'amountMinor')::bigint,(review->>'occurredOn')::date,review->>'description') returning id into result_id;
  else
    select * into cash from public.finance_cash_entries where id=(p->>'cashEntryId')::uuid and household_id=h and owner_user_id=actor;
    insert into public.finance_cash_entries(household_id,owner_user_id,account_id,event_id,direction,amount_minor,occurred_on,description,reversal_of_id)
      values(h,actor,cash.account_id,cash.event_id,(review->>'direction')::public.transaction_direction,cash.amount_minor,(review->>'occurredOn')::date,review->>'description',cash.id) returning id into result_id;
  end if;
  result:=jsonb_build_object('schemaVersion',3,'commandId',command_id,'commandHash',confirmation_hash,'replayed',false,'resultId',result_id);
  insert into app_private.finance_amendment_receipts(actor_id,command_id,household_id,command_hash,response) values(actor,command_id,h,confirmation_hash,result);
  update app_private.finance_amendment_proposals set consumed_at=now() where id=q.id;
  insert into public.audit_log(household_id,actor_user_id,action,resource_type,resource_id,metadata)
    values(h,actor,'finance.'||op,case when op='replace_shared_expense' then 'shared_event' else 'private_cash' end,result_id,jsonb_build_object('command_id',command_id));
  return result;
end $$;

create function public.read_finance_cash_link(event_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household();actor uuid:=auth.uid();e public.finance_shared_events%rowtype;c public.finance_cash_entries%rowtype;
  state text:='not_applicable';account_name text;accounts jsonb:='[]';
begin
  select * into e from public.finance_shared_events where id=event_id and household_id=h;
  if not found then raise exception 'not_available' using errcode='42501'; end if;
  if e.reversal_of_id is null and (e.payer_user_id=actor or (e.kind='settlement' and e.to_user_id=actor)) then
    select * into c from public.finance_cash_entries x where x.event_id=e.id and x.household_id=h and x.owner_user_id=actor and x.reversal_of_id is null;
    if found then
      select name into account_name from public.financial_accounts where id=c.account_id and household_id=h and owner_user_id=actor and visibility='private';
      state:=case when exists(select 1 from public.finance_cash_entries where reversal_of_id=c.id and owner_user_id=actor and household_id=h) then 'reconciled'
        when e.kind='settlement' and exists(select 1 from public.finance_shared_events where reversal_of_id=e.id) then 'reconcile' else 'linked' end;
    elsif not exists(select 1 from public.finance_shared_events where reversal_of_id=e.id) then state:='unlinked';end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name) order by a.name,a.id),'[]') into accounts from
      (select id,name from public.financial_accounts where household_id=h and owner_user_id=actor and visibility='private' and not is_archived and currency_code='BRL' order by name,id limit 500) a;
  end if;
  return jsonb_build_object('schemaVersion',3,'eventId',e.id,'status',state,'cashEntryId',c.id,'accountId',c.account_id,'accountName',account_name,'accounts',accounts);
end $$;

create function public.read_finance_cash(query jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household();actor uuid:=auth.uid();first_day date;last_day date;page_offset integer;result jsonb;
begin
  if not app_private.sharing_keys(query,array['month','offset']) or jsonb_typeof(query->'month') is distinct from 'string' or query->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or jsonb_typeof(query->'offset') is distinct from 'number' or query->>'offset' !~ '^(0|[1-9][0-9]{0,5})$' then raise exception 'validation_error' using errcode='22023'; end if;
  first_day:=((query->>'month')||'-01')::date;last_day:=(first_day+interval '1 month')::date;page_offset:=(query->>'offset')::integer;
  if page_offset>100000 then raise exception 'validation_error' using errcode='22023';end if;
  with personal as (
    select t.id,'personal'::text as source,a.name as account_name,t.direction,t.amount_minor,
      greatest(t.occurred_on,coalesce(o.occurred_on,t.occurred_on)) as occurred_on,t.description,null::uuid as event_id,t.reversal_of_id,false as can_reconcile
    from public.transactions t join public.financial_accounts a on a.id=t.account_id and a.household_id=h and a.owner_user_id=actor and a.visibility='private'
    left join public.transactions o on o.id=t.reversal_of_id and o.household_id=h and o.owner_user_id=actor and o.visibility='private' and o.account_id=t.account_id
    where t.household_id=h and t.owner_user_id=actor and t.visibility='private' and t.currency_code='BRL' and (t.reversal_of_id is null or o.id is not null)
  ), payments as (
    select c.id,'payment'::text as source,a.name as account_name,c.direction,c.amount_minor,c.occurred_on,c.description,c.event_id,c.reversal_of_id,
      c.reversal_of_id is null and e.kind='settlement' and exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id)
        and not exists(select 1 from public.finance_cash_entries r where r.reversal_of_id=c.id) as can_reconcile
    from public.finance_cash_entries c join public.financial_accounts a on a.id=c.account_id and a.household_id=h and a.owner_user_id=actor and a.visibility='private'
    join public.finance_shared_events e on e.id=c.event_id and e.household_id=h where c.household_id=h and c.owner_user_id=actor
  ), combined as materialized (
    select * from personal union all select * from payments
  ), monthly as materialized (
    select * from combined where occurred_on>=first_day and occurred_on<last_day and occurred_on<=(now() at time zone 'America/Bahia')::date
  ), page as (
    select * from monthly order by occurred_on desc,id desc,source limit 30 offset page_offset
  ), totals as (
    select coalesce(sum(amount_minor) filter(where direction='income'),0) as income,coalesce(sum(amount_minor) filter(where direction='expense'),0) as expense from monthly
  ) select jsonb_build_object('schemaVersion',3,'actorUserId',actor,'month',query->>'month','incomeMinor',income::text,'expenseMinor',expense::text,'netMinor',(income-expense)::text,
    'snapshotToken',encode(extensions.digest(coalesce((select jsonb_agg(to_jsonb(monthly) order by occurred_on desc,id desc,source) from monthly),'[]')::text,'sha256'),'hex'),
    'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'source',source,'accountName',account_name,'direction',direction,'amountMinor',amount_minor::text,'occurredOn',occurred_on,'description',description,'originEventId',event_id,'reversalOfId',reversal_of_id,'canReconcile',can_reconcile) order by occurred_on desc,id desc,source) from page),'[]'),
    'hasMore',exists(select 1 from monthly offset page_offset+30 limit 1)) into result from totals;
  return result;
exception when invalid_text_representation or datetime_field_overflow then raise exception 'validation_error' using errcode='22023';end $$;

revoke all on function app_private.reverse_expense_cash(),app_private.validate_finance_amendment(jsonb,uuid,uuid) from public,anon,authenticated;
revoke all on function public.prepare_finance_amendment(jsonb),public.confirm_finance_amendment(uuid,uuid,text),public.read_finance_cash_link(uuid),public.read_finance_cash(jsonb) from public,anon,authenticated;
grant execute on function public.prepare_finance_amendment(jsonb),public.confirm_finance_amendment(uuid,uuid,text),public.read_finance_cash_link(uuid),public.read_finance_cash(jsonb) to authenticated;
