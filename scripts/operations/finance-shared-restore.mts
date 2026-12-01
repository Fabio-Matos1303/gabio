import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { sharedFinanceBackupSchema } from "../../packages/contracts/src/finance-backup.ts";

export function prepareSharedRestore(input: unknown) {
  const doc = sharedFinanceBackupSchema.parse(input);
  const encoded = JSON.stringify(doc);
  const digest = createHash("sha256").update(encoded).digest("hex");
  const identityUserIds = [
    ...new Set([
      ...doc.memberUserIds,
      ...doc.categories.map((c) => c.created_by),
      ...doc.events.flatMap((e) => [
        e.created_by,
        e.payer_user_id,
        ...(e.to_user_id ? [e.to_user_id] : []),
      ]),
      ...doc.shares.map((s) => s.user_id),
      ...doc.replacements.map((r) => r.created_by),
    ]),
  ].sort();
  // JSON remains data: no archive value is interpreted as SQL or psql input.
  const literal = `'${encoded.replaceAll("'", "''")}'::jsonb`;
  const sql = `\n\\set ON_ERROR_STOP on
begin;
set local standard_conforming_strings=on;
set local lock_timeout='5s';
set local statement_timeout='30s';
set local row_security=on;
create temp table restore_document(d jsonb) on commit drop;
insert into restore_document values(${literal});
lock table public.finance_shared_events, public.finance_shared_shares, public.finance_shared_replacements,
  public.finance_cash_entries, public.finance_categories, public.household_members in share row exclusive mode;
do $$
declare d jsonb; h uuid; members jsonb;
begin
  if current_setting('gabio.restore_sandbox',true) is distinct from 'on' then raise exception 'isolated_restore_only'; end if;
  select r.d into d from restore_document r; h:=(d->>'householdId')::uuid;
  if not exists(select 1 from public.households where id=h) then raise exception 'missing_identity_prerequisites'; end if;
  if (select count(*) from public.profiles where id in (${identityUserIds.map((id) => `'${id}'::uuid`).join(",")}))<>${identityUserIds.length}
    then raise exception 'missing_identity_prerequisites'; end if;
  if exists(select 1 from public.household_members where user_id in (${identityUserIds.map((id) => `'${id}'::uuid`).join(",")}) and household_id<>h)
    then raise exception 'identity_household_mismatch'; end if;
  if exists(select 1 from public.google_calendar_connections) or exists(select 1 from app_private.google_calendar_credentials)
    or exists(select 1 from public.outbox_events) or exists(select 1 from public.task_calendar_links)
    then raise exception 'identity_only_sandbox_required'; end if;
  select jsonb_agg(user_id order by user_id) into members from public.household_members where household_id=h;
  if members is distinct from (select jsonb_agg(x order by x) from jsonb_array_elements_text(d->'memberUserIds') x) then raise exception 'membership_mismatch'; end if;
  if exists(select 1 from public.finance_shared_events where household_id=h)
    or exists(select 1 from public.finance_cash_entries where household_id=h)
    or exists(select 1 from public.finance_categories where household_id=h)
    or exists(select 1 from app_private.finance_sharing_proposals where household_id=h)
    or exists(select 1 from app_private.finance_amendment_proposals where household_id=h)
    then raise exception 'restore_target_not_empty'; end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('finance_shared_events','finance_shared_shares','finance_shared_replacements','finance_cash_entries','finance_categories') and not c.relrowsecurity)
    then raise exception 'rls_required'; end if;
end $$;
-- Preserve historical category authors with the original membership trigger active.
-- The isolated, locked transaction restores exactly the original memberships.
create temp table restore_members on commit drop as select m.* from public.household_members m
  cross join restore_document where m.household_id=(d->>'householdId')::uuid;
do $$
declare d jsonb; h uuid; c jsonb;
begin
  select r.d into d from restore_document r; h:=(d->>'householdId')::uuid;
  for c in select value from jsonb_array_elements(d->'categories') loop
    delete from public.household_members where household_id=h;
    insert into public.household_members(household_id,user_id,role) values(h,(c->>'created_by')::uuid,'member');
    insert into public.finance_categories(id,household_id,created_by,visibility,name,kind,is_archived,archived_at,version,created_at,updated_at)
    values((c->>'id')::uuid,h,(c->>'created_by')::uuid,'household',c->>'name',(c->>'kind')::public.finance_category_kind,
      (c->>'is_archived')::boolean,(c->>'archived_at')::timestamptz,(c->>'version')::integer,(c->>'created_at')::timestamptz,(c->>'updated_at')::timestamptz);
  end loop;
  delete from public.household_members where household_id=h;
  insert into public.household_members select * from restore_members;
end $$;
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,currency_code,occurred_on,category_id,split_method,reversal_of_id,created_at)
select e.id,(d->>'householdId')::uuid,e.created_by,e.payer_user_id,e.to_user_id,e.kind,e.description,e.amount_minor::bigint,e.currency_code,e.occurred_on,e.category_id,e.split_method,e.reversal_of_id,e.created_at
from restore_document cross join lateral jsonb_to_recordset(d->'events') as e(id uuid,created_by uuid,payer_user_id uuid,to_user_id uuid,kind text,description text,amount_minor text,currency_code text,occurred_on date,category_id uuid,split_method text,reversal_of_id uuid,created_at timestamptz)
order by (e.reversal_of_id is not null),e.id;
insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor)
select s.event_id,(d->>'householdId')::uuid,s.user_id,s.amount_minor::bigint
from restore_document cross join lateral jsonb_to_recordset(d->'shares') as s(event_id uuid,user_id uuid,amount_minor text);
insert into public.finance_shared_replacements(original_event_id,replacement_event_id,reversal_event_id,household_id,created_by,created_at)
select r.original_event_id,r.replacement_event_id,r.reversal_event_id,(d->>'householdId')::uuid,r.created_by,r.created_at
from restore_document cross join lateral jsonb_to_recordset(d->'replacements') as r(original_event_id uuid,replacement_event_id uuid,reversal_event_id uuid,created_by uuid,created_at timestamptz);
insert into app_private.finance_sharing_revisions(household_id,revision)
select (d->>'householdId')::uuid,1 from restore_document
on conflict(household_id) do update set revision=finance_sharing_revisions.revision+1;
insert into public.audit_log(household_id,actor_user_id,action,resource_type,resource_id,metadata)
select (d->>'householdId')::uuid,(d->>'exportedBy')::uuid,'finance.shared_restore','household',(d->>'householdId')::uuid,
  jsonb_build_object('sha256','${digest}','eventCount',jsonb_array_length(d->'events'),'schemaVersion',2) from restore_document;
set constraints all immediate;
commit;
`;
  return {
    sql,
    digest,
    identityUserIds,
    counts: {
      events: doc.events.length,
      shares: doc.shares.length,
      categories: doc.categories.length,
      replacements: doc.replacements.length,
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [file, mode = "--check"] = process.argv.slice(2);
    if (
      !file ||
      !["--check", "--apply-local"].includes(mode) ||
      process.argv.length > 4
    )
      throw new Error("usage");
    if (statSync(file).size > 25 * 1024 * 1024) throw new Error("size");
    const plan = prepareSharedRestore(JSON.parse(readFileSync(file, "utf8")));
    console.log(
      JSON.stringify({
        valid: true,
        ...plan.counts,
        identityCount: plan.identityUserIds.length,
        sha256: plan.digest,
      }),
    );
    if (mode === "--apply-local") {
      const container = "gabio-finance-restore-qa";
      const inspect = spawnSync(
        "docker",
        [
          "inspect",
          "--format",
          '{{index .Config.Labels "com.gabio.purpose"}}',
          container,
        ],
        { encoding: "utf8", timeout: 10000 },
      );
      if (
        inspect.status !== 0 ||
        inspect.stdout.trim() !== "finance-restore-qa"
      )
        throw new Error("sandbox");
      const result = spawnSync(
        "docker",
        [
          "exec",
          "-i",
          container,
          "psql",
          "-h",
          "/var/run/postgresql",
          "-X",
          "-U",
          "supabase_admin",
          "-d",
          "postgres",
          "-q",
        ],
        {
          input: plan.sql,
          encoding: "utf8",
          timeout: 45000,
          maxBuffer: 1024 * 1024,
        },
      );
      if (result.status !== 0) throw new Error("restore");
      console.log("Restauração local confirmada.");
    }
  } catch {
    // Never print a malformed archive, database statement or private row in errors.
    console.error(
      "Não foi possível validar ou restaurar. Confira o arquivo, o destino isolado e os pré-requisitos.",
    );
    process.exitCode = 1;
  }
}
