create table app_private.finance_split_preferences (
  household_id uuid not null references public.households(id),
  actor_id uuid not null references public.profiles(id),
  other_user_id uuid not null references public.profiles(id),
  split_method text not null check(split_method in ('equal','percentage')),
  own_basis_points integer not null check(own_basis_points between 0 and 10000),
  version integer not null check(version between 1 and 2147483646),
  primary key(household_id,actor_id),
  check(actor_id<>other_user_id),check(split_method<>'equal' or own_basis_points=5000)
);
create table app_private.finance_preference_proposals (
  id uuid primary key default extensions.gen_random_uuid(),actor_id uuid not null references public.profiles(id),
  household_id uuid not null references public.households(id),command_id uuid not null,command jsonb not null,
  command_hash text not null,review jsonb not null,expires_at timestamptz not null default now()+interval '10 minutes',consumed_at timestamptz
);
create index preference_proposals_actor on app_private.finance_preference_proposals(actor_id,expires_at);
create table app_private.finance_preference_receipts (
  actor_id uuid not null references public.profiles(id),command_id uuid not null,household_id uuid not null references public.households(id),
  command_hash text not null,response jsonb not null,primary key(actor_id,command_id)
);
alter table app_private.finance_split_preferences enable row level security;
alter table app_private.finance_preference_proposals enable row level security;
alter table app_private.finance_preference_receipts enable row level security;
revoke all on app_private.finance_split_preferences,app_private.finance_preference_proposals,app_private.finance_preference_receipts from public,anon,authenticated;

create function public.read_own_finance_split_preference()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); other_id uuid; p app_private.finance_split_preferences%rowtype; valid boolean;
begin
  select user_id into other_id from public.household_members where household_id=h and user_id<>actor;
  select * into p from app_private.finance_split_preferences where household_id=h and actor_id=actor;
  valid:=other_id is not null and (p.actor_id is null or p.other_user_id=other_id);
  return jsonb_build_object('schemaVersion',1,'actorUserId',actor,'otherUserId',other_id,'version',coalesce(p.version,0),
    'splitMethod',case when valid then coalesce(p.split_method,'equal') else 'equal' end,
    'ownBasisPoints',case when valid then coalesce(p.own_basis_points,5000) else 5000 end,'applicable',valid);
end $$;

create function app_private.finance_preference_review(command jsonb,h uuid,actor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb:=command->'payload'; other_id uuid; other_name text; current_version integer;
begin
  if not app_private.sharing_keys(command,array['schemaVersion','commandId','type','payload'])
    or command->'schemaVersion' is distinct from '1'::jsonb or command->>'type' is distinct from 'set_own_split_preference'
    or jsonb_typeof(command->'commandId') is distinct from 'string'
    or not app_private.sharing_keys(p,array['expectedVersion','otherUserId','splitMethod','ownBasisPoints'])
    or jsonb_typeof(p->'expectedVersion') is distinct from 'number' or p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,9})$'
    or jsonb_typeof(p->'ownBasisPoints') is distinct from 'number' or p->>'ownBasisPoints' !~ '^(0|[1-9][0-9]{0,4})$'
    or jsonb_typeof(p->'otherUserId') is distinct from 'string' or jsonb_typeof(p->'splitMethod') is distinct from 'string' or p->>'splitMethod' not in ('equal','percentage')
    then raise exception 'validation_error' using errcode='22023'; end if;
  perform (command->>'commandId')::uuid;
  if (p->>'expectedVersion')::bigint>2147483645 or (p->>'ownBasisPoints')::integer>10000
    or (p->>'splitMethod'='equal' and (p->>'ownBasisPoints')::integer<>5000) then raise exception 'validation_error' using errcode='22023';end if;
  other_id:=(p->>'otherUserId')::uuid;
  if (select count(*) from public.household_members where household_id=h)<>2
    or other_id=actor or not exists(select 1 from public.household_members where household_id=h and user_id=other_id)
    then raise exception 'not_available' using errcode='42501'; end if;
  select coalesce((select version from app_private.finance_split_preferences where household_id=h and actor_id=actor),0) into current_version;
  if current_version<>(p->>'expectedVersion')::integer then raise exception 'stale_review' using errcode='40001';end if;
  select display_name into other_name from public.profiles where id=other_id;
  return jsonb_build_object('otherUserId',other_id,'otherDisplayName',other_name,'splitMethod',p->>'splitMethod',
    'ownBasisPoints',(p->>'ownBasisPoints')::integer,'otherBasisPoints',10000-(p->>'ownBasisPoints')::integer,'expectedVersion',current_version);
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'validation_error' using errcode='22023';
end $$;

create function public.prepare_finance_split_preference(command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); review jsonb; q app_private.finance_preference_proposals%rowtype;
begin
  insert into app_private.finance_sharing_revisions(household_id) values(h) on conflict do nothing;
  perform 1 from app_private.finance_sharing_revisions where household_id=h for update;
  review:=app_private.finance_preference_review(command,h,actor);
  insert into app_private.finance_preference_proposals(actor_id,household_id,command_id,command,command_hash,review)
    values(actor,h,(command->>'commandId')::uuid,command,encode(extensions.digest(command::text,'sha256'),'hex'),review) returning * into q;
  return jsonb_build_object('schemaVersion',1,'proposalId',q.id,'commandId',q.command_id,'commandHash',q.command_hash,'expiresAt',q.expires_at,'review',review);
end $$;

create function public.confirm_finance_split_preference(command_id uuid,proposal_id uuid,confirmation_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); q app_private.finance_preference_proposals%rowtype;
  receipt app_private.finance_preference_receipts%rowtype; review jsonb; result jsonb; new_version integer;
begin
  perform 1 from app_private.finance_sharing_revisions where household_id=h for update;
  perform 1 from public.household_members where household_id=h order by user_id for share;
  if app_private.sharing_household() is distinct from h then raise exception 'not_available' using errcode='42501';end if;
  select * into q from app_private.finance_preference_proposals where id=proposal_id and actor_id=actor and household_id=h for update;
  if q.id is null or q.command_id is distinct from command_id or q.command_hash is distinct from confirmation_hash
    or encode(extensions.digest(q.command::text,'sha256'),'hex') is distinct from confirmation_hash
    then raise exception 'not_available' using errcode='42501';end if;
  select * into receipt from app_private.finance_preference_receipts r where r.actor_id=actor and r.command_id=confirm_finance_split_preference.command_id;
  if found then
    if receipt.household_id<>h or receipt.command_hash<>confirmation_hash then raise exception 'idempotency_conflict' using errcode='22023';end if;
    return jsonb_set(receipt.response,'{replayed}','true'::jsonb);
  end if;
  if q.consumed_at is not null then raise exception 'idempotency_conflict' using errcode='22023';end if;
  if q.expires_at<=now() then raise exception 'proposal_expired' using errcode='22023';end if;
  review:=app_private.finance_preference_review(q.command,h,actor);
  if review<>q.review then raise exception 'stale_review' using errcode='40001';end if;
  new_version:=(review->>'expectedVersion')::integer+1;
  insert into app_private.finance_split_preferences(household_id,actor_id,other_user_id,split_method,own_basis_points,version)
    values(h,actor,(review->>'otherUserId')::uuid,review->>'splitMethod',(review->>'ownBasisPoints')::integer,new_version)
    on conflict(household_id,actor_id) do update set other_user_id=excluded.other_user_id,split_method=excluded.split_method,own_basis_points=excluded.own_basis_points,version=excluded.version;
  result:=jsonb_build_object('schemaVersion',1,'commandId',command_id,'commandHash',confirmation_hash,'replayed',false,'version',new_version);
  insert into app_private.finance_preference_receipts values(actor,command_id,h,confirmation_hash,result);
  update app_private.finance_preference_proposals set consumed_at=now() where id=q.id;
  insert into public.audit_log(household_id,actor_user_id,action,resource_type,metadata)
    values(h,actor,'finance.split_preference','private_preference',jsonb_build_object('command_id',command_id));
  return result;
end $$;

create function public.read_finance_household(query jsonb)
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='5s' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); base jsonb; filters jsonb; snapshot text;
  month_start date; month_end date; cursor_day date; cursor_id uuid; category uuid; payer uuid; search text;
  page jsonb; last_row jsonb; next_cursor jsonb; more boolean; filter_categories jsonb; category_digest text;
begin
  if not app_private.sharing_keys(query,array['month','kind','categoryId','payerUserId','status','search','cursor'])
    or jsonb_typeof(query->'month') is distinct from 'string' or query->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or jsonb_typeof(query->'kind') is distinct from 'string' or jsonb_typeof(query->'status') is distinct from 'string'
    or query->>'kind' not in ('all','expense','settlement') or query->>'status' not in ('all','active','reversed')
    or jsonb_typeof(query->'search') is distinct from 'string' or char_length(query->>'search')>120
    or (query->'categoryId'<>'null'::jsonb and jsonb_typeof(query->'categoryId') is distinct from 'string')
    or (query->'payerUserId'<>'null'::jsonb and jsonb_typeof(query->'payerUserId') is distinct from 'string')
    then raise exception 'validation_error' using errcode='22023';end if;
  month_start:=((query->>'month')||'-01')::date; month_end:=(month_start+interval '1 month')::date;
  category:=(query->>'categoryId')::uuid;payer:=(query->>'payerUserId')::uuid;search:=trim(query->>'search');
  base:=public.read_finance_sharing(jsonb_build_object('month',query->>'month','offset',0));
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id),'[]') into filter_categories from
    (select id,name from public.finance_categories where household_id=h and visibility='household' order by name,id limit 1000) c;
  filters:=(query-'cursor')||jsonb_build_object('search',search);
  select encode(extensions.digest(coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'kind',kind,'archived',is_archived) order by id),'[]')::text,'sha256'),'hex')
    into category_digest from public.finance_categories where household_id=h and visibility='household';
  snapshot:=encode(extensions.digest(jsonb_build_object('actor',actor,'household',h,'filters',filters,'revision',base->'revision',
    'members',base->'members','categories',category_digest,'today',(now() at time zone 'America/Bahia')::date)::text,'sha256'),'hex');
  if query->'cursor'<>'null'::jsonb then
    if not app_private.sharing_keys(query->'cursor',array['date','id','token'])
      or jsonb_typeof(query#>'{cursor,date}') is distinct from 'string' or query#>>'{cursor,date}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(query#>'{cursor,id}') is distinct from 'string' or jsonb_typeof(query#>'{cursor,token}') is distinct from 'string'
      then raise exception 'validation_error' using errcode='22023';end if;
    cursor_day:=(query#>>'{cursor,date}')::date;cursor_id:=(query#>>'{cursor,id}')::uuid;
    if query#>>'{cursor,token}' is distinct from snapshot then raise exception 'stale_cursor' using errcode='40001';end if;
  end if;
  with candidates as (
    select e.* from public.finance_shared_events e where e.household_id=h and e.occurred_on>=month_start and e.occurred_on<month_end
      and (query->>'kind'='all' or e.kind=query->>'kind') and (category is null or e.category_id=category)
      and (payer is null or e.payer_user_id=payer) and position(lower(search) in lower(e.description))>0
      and (query->>'status'='all' or (query->>'status'='active' and e.reversal_of_id is null and not exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id and r.household_id=h))
        or (query->>'status'='reversed' and (e.reversal_of_id is not null or exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id and r.household_id=h))))
      and (cursor_day is null or (e.occurred_on,e.id)<(cursor_day,cursor_id))
      order by e.occurred_on desc,e.id desc limit 31
  ), rows as (
    select jsonb_build_object('id',e.id,'kind',e.kind,'createdBy',e.created_by,'payerUserId',e.payer_user_id,'toUserId',e.to_user_id,
      'description',e.description,'amountMinor',e.amount_minor::text,'occurredOn',e.occurred_on,'categoryId',e.category_id,'categoryName',c.name,
      'reversalOfId',e.reversal_of_id,'reversed',exists(select 1 from public.finance_shared_events r where r.reversal_of_id=e.id and r.household_id=h),
      'shares',coalesce((select jsonb_agg(jsonb_build_object('userId',s.user_id,'amountMinor',s.amount_minor::text) order by s.user_id) from public.finance_shared_shares s where s.event_id=e.id and s.household_id=h),'[]')) value,e.occurred_on,e.id
      from candidates e left join public.finance_categories c on c.id=e.category_id and c.household_id=h and c.visibility='household'
      order by e.occurred_on desc,e.id desc limit 30
  ) select coalesce((select jsonb_agg(value order by occurred_on desc,id desc) from rows),'[]'),(select count(*)>30 from candidates) into page,more;
  if more then last_row:=page->29;next_cursor:=jsonb_build_object('date',last_row->>'occurredOn','id',last_row->>'id','token',snapshot);end if;
  return base||jsonb_build_object('entries',page,'hasMore',more,'snapshotToken',snapshot,'nextCursor',next_cursor,'filterCategories',filter_categories);
exception when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then raise exception 'validation_error' using errcode='22023';
end $$;

revoke all on function app_private.finance_preference_review(jsonb,uuid,uuid) from public,anon,authenticated;
revoke all on function public.read_own_finance_split_preference(),public.prepare_finance_split_preference(jsonb),public.confirm_finance_split_preference(uuid,uuid,text),public.read_finance_household(jsonb) from public,anon;
grant execute on function public.read_own_finance_split_preference(),public.prepare_finance_split_preference(jsonb),public.confirm_finance_split_preference(uuid,uuid,text),public.read_finance_household(jsonb) to authenticated;
