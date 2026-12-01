-- Keep pending private proposals bounded without changing the shared revision.
create or replace function public.prepare_finance_split_preference(command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=app_private.sharing_household(); actor uuid:=auth.uid(); review jsonb; q app_private.finance_preference_proposals%rowtype;
begin
  insert into app_private.finance_sharing_revisions(household_id) values(h) on conflict do nothing;
  perform 1 from app_private.finance_sharing_revisions where household_id=h for update;
  if (select count(*) from app_private.finance_preference_proposals where actor_id=actor and consumed_at is null and expires_at>now())>=100
    then raise exception 'temporarily_unavailable' using errcode='54000';end if;
  review:=app_private.finance_preference_review(command,h,actor);
  insert into app_private.finance_preference_proposals(actor_id,household_id,command_id,command,command_hash,review)
    values(actor,h,(command->>'commandId')::uuid,command,encode(extensions.digest(command::text,'sha256'),'hex'),review) returning * into q;
  return jsonb_build_object('schemaVersion',1,'proposalId',q.id,'commandId',q.command_id,'commandHash',q.command_hash,'expiresAt',q.expires_at,'review',review);
end $$;
