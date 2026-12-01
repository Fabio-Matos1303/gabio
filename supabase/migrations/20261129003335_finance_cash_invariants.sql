create function app_private.validate_cash_entry_invariants()
returns trigger language plpgsql security definer set search_path='' as $$
declare e public.finance_shared_events%rowtype;c public.finance_cash_entries%rowtype;
begin
  if not exists(select 1 from public.financial_accounts where id=new.account_id and household_id=new.household_id and owner_user_id=new.owner_user_id and visibility='private' and currency_code='BRL') then raise exception 'invalid cash account' using errcode='23514';end if;
  select * into e from public.finance_shared_events where id=new.event_id and household_id=new.household_id;
  if e.id is null or e.reversal_of_id is not null then raise exception 'invalid cash origin' using errcode='23514';end if;
  if new.reversal_of_id is null then
    if not exists(select 1 from public.household_members where household_id=new.household_id and user_id=new.owner_user_id)
      or not exists(select 1 from public.financial_accounts where id=new.account_id and not is_archived)
      or new.amount_minor<>e.amount_minor or new.occurred_on<>e.occurred_on
      or exists(select 1 from public.finance_shared_events where reversal_of_id=e.id)
      or not ((e.payer_user_id=new.owner_user_id and new.direction='expense') or (e.kind='settlement' and e.to_user_id=new.owner_user_id and new.direction='income'))
    then raise exception 'invalid cash payment' using errcode='23514';end if;
  else
    select * into c from public.finance_cash_entries where id=new.reversal_of_id and household_id=new.household_id and owner_user_id=new.owner_user_id;
    if c.id is null or c.reversal_of_id is not null or c.event_id<>new.event_id or c.account_id<>new.account_id
      or c.amount_minor<>new.amount_minor or c.direction=new.direction or new.occurred_on<c.occurred_on
      or not exists(select 1 from public.finance_shared_events where reversal_of_id=e.id)
    then raise exception 'invalid cash reversal' using errcode='23514';end if;
  end if;
  return new;
end $$;
create trigger cash_entry_invariants before insert on public.finance_cash_entries for each row execute function app_private.validate_cash_entry_invariants();

create function app_private.validate_replacement_invariants()
returns trigger language plpgsql security definer set search_path='' as $$
declare original public.finance_shared_events%rowtype;replacement public.finance_shared_events%rowtype;reversal public.finance_shared_events%rowtype;
begin
  select * into original from public.finance_shared_events where id=new.original_event_id and household_id=new.household_id;
  select * into replacement from public.finance_shared_events where id=new.replacement_event_id and household_id=new.household_id;
  select * into reversal from public.finance_shared_events where id=new.reversal_event_id and household_id=new.household_id;
  if original.id is null or replacement.id is null or reversal.id is null or original.kind<>'expense' or replacement.kind<>'expense'
    or original.reversal_of_id is not null or replacement.reversal_of_id is not null or reversal.reversal_of_id is distinct from original.id
    or original.created_by<>new.created_by or replacement.created_by<>new.created_by or reversal.created_by<>new.created_by
    or reversal.amount_minor<>original.amount_minor or reversal.kind<>'expense' or reversal.payer_user_id<>original.payer_user_id
  then raise exception 'invalid expense replacement' using errcode='23514';end if;
  return new;
end $$;
create trigger replacement_invariants before insert on public.finance_shared_replacements for each row execute function app_private.validate_replacement_invariants();
revoke all on function app_private.validate_cash_entry_invariants(),app_private.validate_replacement_invariants() from public,anon,authenticated;
