-- Independent shared ledger. This migration does not change the legacy ledger.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create table public.finance_shared_events (
  id uuid primary key default extensions.gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  payer_user_id uuid not null references public.profiles(id) on delete restrict,
  to_user_id uuid references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('expense','settlement')),
  description text not null check (char_length(trim(description)) between 1 and 500),
  amount_minor bigint not null check (amount_minor between 1 and 99999999999),
  currency_code text not null default 'BRL' check (currency_code='BRL'),
  occurred_on date not null,
  category_id uuid,
  split_method text check (split_method in ('equal','percentage','fixed')),
  reversal_of_id uuid,
  created_at timestamptz not null default now(),
  unique(id,household_id),
  foreign key(category_id,household_id) references public.finance_categories(id,household_id) on delete restrict,
  foreign key(reversal_of_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict,
  check (created_by=payer_user_id),
  check ((kind='expense' and to_user_id is null and split_method is not null)
    or (kind='settlement' and to_user_id is not null and to_user_id<>payer_user_id and split_method is null and category_id is null))
);
create unique index finance_shared_one_reversal on public.finance_shared_events(reversal_of_id) where reversal_of_id is not null;
create index finance_shared_page on public.finance_shared_events(household_id,occurred_on desc,id desc);

create table public.finance_shared_shares (
  event_id uuid not null,
  household_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_minor bigint not null check (amount_minor between 0 and 99999999999),
  primary key(event_id,user_id),
  foreign key(event_id,household_id) references public.finance_shared_events(id,household_id) on delete restrict
);
create index finance_shared_shares_user on public.finance_shared_shares(household_id,user_id,event_id);

create table app_private.finance_sharing_revisions (
  household_id uuid primary key references public.households(id) on delete restrict,
  revision bigint not null default 0 check (revision between 0 and 9007199254740991)
);
create table app_private.finance_sharing_proposals (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  household_id uuid not null references public.households(id) on delete restrict,
  command_id uuid not null,
  command jsonb not null,
  command_hash text not null check (command_hash ~ '^[a-f0-9]{64}$'),
  revision bigint not null,
  review jsonb not null,
  expires_at timestamptz not null default now()+interval '10 minutes',
  consumed_at timestamptz
);
create index finance_sharing_proposals_actor on app_private.finance_sharing_proposals(actor_id,expires_at);
create table app_private.finance_sharing_receipts (
  actor_id uuid not null references public.profiles(id) on delete restrict,
  command_id uuid not null,
  household_id uuid not null references public.households(id) on delete restrict,
  command_hash text not null,
  response jsonb not null,
  primary key(actor_id,command_id)
);

alter table public.finance_shared_events enable row level security;
alter table public.finance_shared_shares enable row level security;
alter table app_private.finance_sharing_revisions enable row level security;
alter table app_private.finance_sharing_proposals enable row level security;
alter table app_private.finance_sharing_receipts enable row level security;
revoke all on public.finance_shared_events, public.finance_shared_shares from public,anon,authenticated;
grant select on public.finance_shared_events, public.finance_shared_shares to authenticated;
revoke all on app_private.finance_sharing_revisions, app_private.finance_sharing_proposals, app_private.finance_sharing_receipts from public,anon,authenticated;
create policy shared_events_read on public.finance_shared_events for select to authenticated
  using(public.is_household_member(household_id));
create policy shared_shares_read on public.finance_shared_shares for select to authenticated
  using(public.is_household_member(household_id) and exists(
    select 1 from public.finance_shared_events e where e.id=event_id and e.household_id=finance_shared_shares.household_id));
create trigger shared_events_immutable before update or delete on public.finance_shared_events
  for each row execute function public.reject_finance_ledger_mutation();
create trigger shared_shares_immutable before update or delete on public.finance_shared_shares
  for each row execute function public.reject_finance_ledger_mutation();

create function app_private.sharing_household()
returns uuid language plpgsql stable security definer set search_path='' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'unauthenticated' using errcode='28000'; end if;
  if (select count(*) from public.household_members where user_id=auth.uid())<>1 then
    raise exception 'not_available' using errcode='42501';
  end if;
  select household_id into h from public.household_members where user_id=auth.uid();
  return h;
end $$;

create function app_private.sharing_keys(value jsonb, required_keys text[])
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(value)='object' and value ?& required_keys
    and (select count(*) from jsonb_object_keys(value))=cardinality(required_keys),false)
$$;

create function app_private.sharing_credit(h uuid, actor uuid, through_date date)
returns bigint language sql stable set search_path='' as $$
  select coalesce(sum((case when e.reversal_of_id is null then 1 else -1 end)::bigint *
    case when e.kind='expense' then
      (case when e.payer_user_id=actor then e.amount_minor else 0 end) - coalesce(s.amount_minor,0)
    else case when e.payer_user_id=actor then e.amount_minor when e.to_user_id=actor then -e.amount_minor else 0 end end),0)::bigint
  from public.finance_shared_events e left join public.finance_shared_shares s on s.event_id=e.id and s.user_id=actor
  where e.household_id=h and e.occurred_on<=through_date
$$;

-- Returns only canonical economic information needed for human review.
create function app_private.validate_sharing_command(command jsonb, h uuid, actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  p jsonb; op text; total bigint; day date; today date := (now() at time zone 'America/Bahia')::date;
  shares jsonb := '[]'; member jsonb; weights bigint := 0; count_members integer;
  target public.finance_shared_events%rowtype; delta bigint; credit bigint; own_share bigint;
begin
  if not app_private.sharing_keys(command,array['schemaVersion','commandId','type','payload'])
    or command->'schemaVersion' is distinct from '2'::jsonb or jsonb_typeof(command->'commandId') is distinct from 'string'
    or jsonb_typeof(command->'type') is distinct from 'string' then
    raise exception 'validation_error' using errcode='22023';
  end if;
  perform (command->>'commandId')::uuid;
  p:=command->'payload'; op:=command->>'type';
  credit:=app_private.sharing_credit(h,actor,today);
  if op='create_shared_expense' then
    if not app_private.sharing_keys(p,array['description','amountMinor','currencyCode','occurredOn','categoryId','splitMethod','members'])
      or jsonb_typeof(p->'description') is distinct from 'string' or char_length(trim(p->>'description')) not between 1 and 500
      or jsonb_typeof(p->'splitMethod') is distinct from 'string' or p->>'splitMethod' not in ('equal','percentage','fixed')
      or jsonb_typeof(p->'members') is distinct from 'array' then raise exception 'validation_error' using errcode='22023'; end if;
    if jsonb_array_length(p->'members')<>2 or (select count(*) from public.household_members where household_id=h)<>2 then
      raise exception 'not_available' using errcode='42501'; end if;
    if p->'categoryId'<>'null'::jsonb then
      if jsonb_typeof(p->'categoryId') is distinct from 'string' then raise exception 'validation_error' using errcode='22023'; end if;
      perform 1 from public.finance_categories c where c.id=(p->>'categoryId')::uuid and c.household_id=h
        and c.visibility='household' and not c.is_archived and c.kind in ('expense','both') for share;
      if not found then raise exception 'not_available' using errcode='42501'; end if;
    end if;
    for member in select value from jsonb_array_elements(p->'members') loop
      if not app_private.sharing_keys(member,array['userId','value'])
        or jsonb_typeof(member->'userId') is distinct from 'string' or jsonb_typeof(member->'value') is distinct from 'string'
        or member->>'value' !~ '^(0|[1-9][0-9]{0,10})$' then raise exception 'validation_error' using errcode='22023'; end if;
      if not exists(select 1 from public.household_members where household_id=h and user_id=(member->>'userId')::uuid) then
        raise exception 'not_available' using errcode='42501'; end if;
      weights:=weights+(member->>'value')::bigint;
      if p->>'splitMethod'='equal' and member->>'value'<>'1' then raise exception 'validation_error' using errcode='22023'; end if;
    end loop;
    select count(distinct (value->>'userId')::uuid) into count_members from jsonb_array_elements(p->'members');
    if count_members<>2 then raise exception 'validation_error' using errcode='22023'; end if;
  elsif op='create_settlement' then
    if not app_private.sharing_keys(p,array['toUserId','amountMinor','currencyCode','occurredOn'])
      or jsonb_typeof(p->'toUserId') is distinct from 'string' then raise exception 'validation_error' using errcode='22023'; end if;
    if (p->>'toUserId')::uuid=actor or not exists(select 1 from public.household_members where household_id=h and user_id=(p->>'toUserId')::uuid) then
      raise exception 'not_available' using errcode='42501'; end if;
  elsif op='reverse_shared_event' then
    if not app_private.sharing_keys(p,array['eventId','reason']) or jsonb_typeof(p->'eventId') is distinct from 'string'
      or jsonb_typeof(p->'reason') is distinct from 'string' or char_length(trim(p->>'reason')) not between 1 and 500 then
      raise exception 'validation_error' using errcode='22023'; end if;
    select * into target from public.finance_shared_events e where e.id=(p->>'eventId')::uuid and e.household_id=h
      and e.created_by=actor and e.reversal_of_id is null
      and not exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id);
    if not found then raise exception 'not_available' using errcode='42501'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('userId',s.user_id,'amountMinor',s.amount_minor::text) order by s.user_id),'[]') into shares
      from public.finance_shared_shares s where s.event_id=target.id;
    select amount_minor into own_share from public.finance_shared_shares where event_id=target.id and user_id=actor;
    delta:=case when target.kind='expense' then -(target.amount_minor-coalesce(own_share,0)) else -target.amount_minor end;
    return jsonb_build_object('operation',op,'description',trim(p->>'reason'),'amountMinor',target.amount_minor::text,
      'occurredOn',today,'shares',shares,'creditBeforeMinor',credit::text,'creditAfterMinor',(credit+delta)::text,
      'categoryName',(select name from public.finance_categories where id=target.category_id and household_id=h and visibility='household'),
      'toUserId',target.to_user_id);
  else raise exception 'validation_error' using errcode='22023';
  end if;
  if jsonb_typeof(p->'amountMinor') is distinct from 'string' or p->>'amountMinor' !~ '^[1-9][0-9]{0,10}$'
    or p->'currencyCode' is distinct from '"BRL"'::jsonb or jsonb_typeof(p->'occurredOn') is distinct from 'string'
    or p->>'occurredOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'validation_error' using errcode='22023'; end if;
  total:=(p->>'amountMinor')::bigint; day:=(p->>'occurredOn')::date;
  if day>today then raise exception 'validation_error' using errcode='22023'; end if;
  if op='create_settlement' then
    if credit>=0 or total> -credit or total> -app_private.sharing_credit(h,actor,day) then
      raise exception 'stale_review' using errcode='40001'; end if;
    delta:=total;
  else
    if weights <> (case p->>'splitMethod' when 'equal' then 2 when 'percentage' then 10000 else total end) then
      raise exception 'validation_error' using errcode='22023'; end if;
    with weighted as (
      select (value->>'userId')::uuid as uid,(value->>'value')::bigint as weight from jsonb_array_elements(p->'members')
    ), parts as (
      select uid, (total::numeric*weight/weights)::numeric as exact,
        floor(total::numeric*weight/weights)::bigint as base,
        mod(total::numeric*weight,weights) as remainder from weighted
    ), ranked as (
      select uid,base,row_number() over(order by remainder desc,uid) as rank,
        total-sum(base) over() as leftover from parts
    ) select jsonb_agg(jsonb_build_object('userId',uid,'amountMinor',(base+case when rank<=leftover then 1 else 0 end)::text) order by uid)
      into shares from ranked;
    select (value->>'amountMinor')::bigint into own_share from jsonb_array_elements(shares) where (value->>'userId')::uuid=actor;
    delta:=total-own_share;
  end if;
  return jsonb_build_object('operation',op,'description',case when op='create_settlement' then 'Acerto entre pessoas' else trim(p->>'description') end,
    'amountMinor',total::text,'occurredOn',day,'shares',shares,'creditBeforeMinor',credit::text,'creditAfterMinor',(credit+delta)::text,
    'categoryName',(select name from public.finance_categories where id=(p->>'categoryId')::uuid and household_id=h and visibility='household'),
    'toUserId',p->>'toUserId');
exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then
  raise exception 'validation_error' using errcode='22023';
end $$;

create function public.prepare_finance_sharing(command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); rev bigint; review jsonb; proposal app_private.finance_sharing_proposals%rowtype;
begin
  insert into app_private.finance_sharing_revisions(household_id) values(h) on conflict do nothing;
  select revision into rev from app_private.finance_sharing_revisions where household_id=h for update;
  review:=app_private.validate_sharing_command(command,h,actor);
  insert into app_private.finance_sharing_proposals(actor_id,household_id,command_id,command,command_hash,revision,review)
    values(actor,h,(command->>'commandId')::uuid,command,encode(extensions.digest(command::text,'sha256'),'hex'),rev,review) returning * into proposal;
  return jsonb_build_object('schemaVersion',2,'proposalId',proposal.id,'commandId',proposal.command_id,'commandHash',proposal.command_hash,
    'expiresAt',proposal.expires_at,'review',review);
end $$;

create function public.confirm_finance_sharing(command_id uuid, proposal_id uuid, confirmation_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); rev bigint;
  proposal app_private.finance_sharing_proposals%rowtype; receipt app_private.finance_sharing_receipts%rowtype;
  review jsonb; p jsonb; op text; event public.finance_shared_events%rowtype; target public.finance_shared_events%rowtype; result jsonb;
begin
  select revision into rev from app_private.finance_sharing_revisions where household_id=h for update;
  perform 1 from public.household_members where household_id=h order by user_id for share;
  if app_private.sharing_household() is distinct from h then raise exception 'not_available' using errcode='42501'; end if;
  select * into proposal from app_private.finance_sharing_proposals q where q.id=proposal_id and q.actor_id=actor and q.household_id=h for update;
  if proposal.id is null or proposal.command_id is distinct from command_id or proposal.command_hash is distinct from confirmation_hash
    or encode(extensions.digest(proposal.command::text,'sha256'),'hex') is distinct from confirmation_hash then
    raise exception 'not_available' using errcode='42501'; end if;
  select * into receipt from app_private.finance_sharing_receipts r where r.actor_id=actor and r.command_id=confirm_finance_sharing.command_id;
  if found then
    if receipt.household_id<>h or receipt.command_hash<>confirmation_hash then raise exception 'idempotency_conflict' using errcode='22023'; end if;
    return jsonb_set(receipt.response,'{replayed}','true'::jsonb);
  end if;
  if proposal.consumed_at is not null then raise exception 'idempotency_conflict' using errcode='22023'; end if;
  if proposal.expires_at<=now() then raise exception 'proposal_expired' using errcode='22023'; end if;
  if proposal.revision<>rev then raise exception 'stale_review' using errcode='40001'; end if;
  review:=app_private.validate_sharing_command(proposal.command,h,actor);
  if review<>proposal.review then raise exception 'stale_review' using errcode='40001'; end if;
  p:=proposal.command->'payload'; op:=proposal.command->>'type';
  if op='reverse_shared_event' then
    select * into target from public.finance_shared_events where id=(p->>'eventId')::uuid and household_id=h;
    insert into public.finance_shared_events(household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on,category_id,split_method,reversal_of_id)
      values(h,actor,target.payer_user_id,target.to_user_id,target.kind,review->>'description',target.amount_minor,(review->>'occurredOn')::date,target.category_id,target.split_method,target.id) returning * into event;
  else
    insert into public.finance_shared_events(household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on,category_id,split_method)
      values(h,actor,actor,case when op='create_settlement' then (p->>'toUserId')::uuid else null end,
        case when op='create_settlement' then 'settlement' else 'expense' end,review->>'description',(review->>'amountMinor')::bigint,
        (review->>'occurredOn')::date,(p->>'categoryId')::uuid,p->>'splitMethod') returning * into event;
  end if;
  insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor)
    select event.id,h,(value->>'userId')::uuid,(value->>'amountMinor')::bigint from jsonb_array_elements(review->'shares');
  update app_private.finance_sharing_revisions set revision=revision+1 where household_id=h returning revision into rev;
  result:=jsonb_build_object('schemaVersion',2,'commandId',command_id,'commandHash',confirmation_hash,'replayed',false,'eventId',event.id,'revision',rev);
  insert into app_private.finance_sharing_receipts(actor_id,command_id,household_id,command_hash,response) values(actor,command_id,h,confirmation_hash,result);
  update app_private.finance_sharing_proposals set consumed_at=now() where id=proposal.id;
  insert into public.audit_log(household_id,actor_user_id,action,resource_type,resource_id,metadata)
    values(h,actor,'finance.'||op,'shared_event',event.id,jsonb_build_object('command_id',command_id,'revision',rev));
  return result;
end $$;

create function public.read_finance_sharing(query jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); month_start date; month_end date; page_offset integer; result jsonb;
begin
  if not app_private.sharing_keys(query,array['month','offset']) or jsonb_typeof(query->'month') is distinct from 'string'
    or query->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or jsonb_typeof(query->'offset') is distinct from 'number'
    or query->>'offset' !~ '^(0|[1-9][0-9]{0,5})$' then raise exception 'validation_error' using errcode='22023'; end if;
  month_start:=((query->>'month')||'-01')::date; month_end:=(month_start+interval '1 month')::date;
  page_offset:=(query->>'offset')::integer;
  if page_offset>100000 then raise exception 'validation_error' using errcode='22023'; end if;
  with page as (
    select e.* from public.finance_shared_events e where e.household_id=h and e.occurred_on>=month_start and e.occurred_on<month_end
      order by e.occurred_on desc,e.id desc limit 30 offset page_offset
  ), rows as (
    select jsonb_build_object('id',e.id,'kind',e.kind,'createdBy',e.created_by,'payerUserId',e.payer_user_id,'toUserId',e.to_user_id,
      'description',e.description,'amountMinor',e.amount_minor::text,'occurredOn',e.occurred_on,'categoryId',e.category_id,'categoryName',c.name,
      'reversalOfId',e.reversal_of_id,'reversed',exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id),
      'shares',coalesce((select jsonb_agg(jsonb_build_object('userId',s.user_id,'amountMinor',s.amount_minor::text) order by s.user_id)
        from public.finance_shared_shares s where s.event_id=e.id),'[]')) as value,e.occurred_on,e.id from page e
      left join public.finance_categories c on c.id=e.category_id and c.household_id=h and c.visibility='household'
  ) select jsonb_build_object('schemaVersion',2,'actorUserId',actor,'month',query->>'month',
    'revision',coalesce((select revision from app_private.finance_sharing_revisions where household_id=h),0),
    'expenseMinor',coalesce((select sum(case when reversal_of_id is null then amount_minor else -amount_minor end) from public.finance_shared_events
      where household_id=h and kind='expense' and occurred_on>=month_start and occurred_on<month_end),0)::text,
    'ownShareMinor',coalesce((select sum(case when e.reversal_of_id is null then s.amount_minor else -s.amount_minor end)
      from public.finance_shared_events e join public.finance_shared_shares s on s.event_id=e.id and s.user_id=actor
      where e.household_id=h and e.occurred_on>=month_start and e.occurred_on<month_end),0)::text,
    'creditMinor',app_private.sharing_credit(h,actor,(now() at time zone 'America/Bahia')::date)::text,
    'entries',coalesce((select jsonb_agg(value order by occurred_on desc,id desc) from rows),'[]'),
    'hasMore',exists(select 1 from public.finance_shared_events where household_id=h and occurred_on>=month_start and occurred_on<month_end offset page_offset+30 limit 1),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id) from
      (select id,name from public.finance_categories where household_id=h and visibility='household'
        and not is_archived and kind in ('expense','both') order by name,id limit 500) categories),'[]'),
    'members',coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,'displayName',p.display_name) order by m.user_id)
      from public.household_members m join public.profiles p on p.id=m.user_id where m.household_id=h),'[]')) into result;
  return result;
exception when invalid_text_representation or datetime_field_overflow then
  raise exception 'validation_error' using errcode='22023';
end $$;

create function app_private.check_sharing_totals()
returns trigger language plpgsql security definer set search_path='' as $$
declare target_id uuid; k text; total bigint; share_total bigint; share_count integer;
begin
  if tg_table_name='finance_shared_events' then target_id:=new.id; else target_id:=new.event_id; end if;
  select kind,amount_minor into k,total from public.finance_shared_events where id=target_id;
  select count(*),coalesce(sum(amount_minor),0) into share_count,share_total from public.finance_shared_shares where event_id=target_id;
  if (k='expense' and (share_count<>2 or share_total<>total)) or (k='settlement' and share_count<>0) then
    raise exception 'invalid shared totals' using errcode='23514'; end if;
  return null;
end $$;
create constraint trigger shared_events_totals after insert on public.finance_shared_events deferrable initially deferred
  for each row execute function app_private.check_sharing_totals();
create constraint trigger shared_shares_totals after insert on public.finance_shared_shares deferrable initially deferred
  for each row execute function app_private.check_sharing_totals();

revoke all on function app_private.sharing_household(), app_private.sharing_keys(jsonb,text[]),
  app_private.sharing_credit(uuid,uuid,date), app_private.validate_sharing_command(jsonb,uuid,uuid),
  app_private.check_sharing_totals() from public,anon,authenticated;
revoke all on function public.prepare_finance_sharing(jsonb),public.confirm_finance_sharing(uuid,uuid,text),public.read_finance_sharing(jsonb) from public,anon,authenticated;
grant execute on function public.prepare_finance_sharing(jsonb),public.confirm_finance_sharing(uuid,uuid,text),public.read_finance_sharing(jsonb) to authenticated;
