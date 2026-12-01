-- Single-snapshot shared archive. No private ledger or administrative payload.
create function public.export_shared_finance()
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='5s' as $$
declare h uuid; result jsonb;
begin
  h:=app_private.sharing_household();
  if (select count(*) from public.finance_shared_events where household_id=h)>10000
    or (select count(*) from public.finance_shared_shares where household_id=h)>20000
    or (select count(*) from public.finance_categories where household_id=h and visibility='household')>1000
    or (select count(*) from public.finance_shared_replacements where household_id=h)>5000 then
    raise exception 'archive_limit_exceeded' using errcode='54000';
  end if;
  select jsonb_build_object(
    'format','gabio.finance.shared','schemaVersion',2,'currencyUnit','minor',
    'householdId',h,'exportedBy',auth.uid(),'exportedAt',now(),
    'memberUserIds',(select jsonb_agg(user_id order by user_id) from public.household_members where household_id=h),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'created_by',c.created_by,'name',c.name,'kind',c.kind,
      'is_archived',c.is_archived,'archived_at',c.archived_at,'version',c.version,'created_at',c.created_at,'updated_at',c.updated_at) order by c.id)
      from public.finance_categories c where c.household_id=h and c.visibility='household'),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'created_by',e.created_by,'payer_user_id',e.payer_user_id,'to_user_id',e.to_user_id,
      'kind',e.kind,'description',e.description,'amount_minor',e.amount_minor::text,'currency_code',e.currency_code,'occurred_on',e.occurred_on,
      'category_id',e.category_id,'split_method',e.split_method,'reversal_of_id',e.reversal_of_id,'created_at',e.created_at) order by e.occurred_on,e.id)
      from public.finance_shared_events e where e.household_id=h),'[]'),
    'shares',coalesce((select jsonb_agg(jsonb_build_object('event_id',s.event_id,'user_id',s.user_id,'amount_minor',s.amount_minor::text) order by s.event_id,s.user_id)
      from public.finance_shared_shares s where s.household_id=h),'[]'),
    'replacements',coalesce((select jsonb_agg(jsonb_build_object('original_event_id',r.original_event_id,'replacement_event_id',r.replacement_event_id,
      'reversal_event_id',r.reversal_event_id,'created_by',r.created_by,'created_at',r.created_at) order by r.original_event_id)
      from public.finance_shared_replacements r where r.household_id=h),'[]')
  ) into result;
  return result;
end $$;
revoke all on function public.export_shared_finance() from public,anon;
grant execute on function public.export_shared_finance() to authenticated;
