// Synthetic roundtrip only: source and destination are fixed local QA containers.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { prepareSharedRestore } from "./operations/finance-shared-restore.mts";
import { sharedFinanceBackupSchema } from "../packages/contracts/src/finance-backup.ts";

const source = "gabio-finance-amendment-race-qa",
  target = "gabio-finance-restore-qa";
const a = randomUUID(),
  former = randomUUID(),
  current = randomUUID(),
  house = randomUUID(),
  category = randomUUID();
const original = randomUUID(),
  reversal = randomUUID(),
  replacement = randomUUID(),
  settlement = randomUUID();
const exec = (container: string, sql: string, expectFailure = false) => {
  const r = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-X",
      "-h",
      "/var/run/postgresql",
      "-U",
      "supabase_admin",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-Atq",
    ],
    {
      input: sql,
      encoding: "utf8",
      timeout: 45000,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  if (expectFailure) {
    assert.notEqual(r.status, 0, "expected atomic rejection");
    return r.stderr;
  }
  if (r.status !== 0) throw new Error(`Synthetic SQL failed: ${r.stderr}`);
  return r.stdout.trim();
};
const identities = `insert into auth.users(id,email,raw_user_meta_data) values
('${a}','${a}@example.test','{"display_name":"Pessoa A"}'),('${former}','${former}@example.test','{"display_name":"Pessoa anterior"}'),('${current}','${current}@example.test','{"display_name":"Pessoa atual"}');
insert into public.households(id,name,created_by) values('${house}','Casa sintética backup','${a}');
insert into public.household_members(household_id,user_id,role) values('${house}','${a}','owner'),('${house}','${current}','member');`;
const actor = (sql: string) =>
  `set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);${sql}`;
const read = (container: string) =>
  JSON.parse(
    exec(container, actor("select public.export_shared_finance()"))
      .split("\n")
      .at(-1)!,
  );
exec(source, identities);
exec(
  source,
  `begin;
delete from public.household_members where household_id='${house}' and user_id='${current}';
insert into public.household_members(household_id,user_id) values('${house}','${former}');
insert into public.finance_categories(id,household_id,created_by,name,kind,is_archived,archived_at) values('${category}','${house}','${former}','Categoria histórica sintética','expense',true,now());
insert into public.finance_categories(household_id,created_by,owner_user_id,visibility,name) values('${house}','${former}','${former}','private','PRIVADO SENTINELA');
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,kind,description,amount_minor,occurred_on,category_id,split_method,reversal_of_id) values
('${original}','${house}','${former}','${former}','expense','Compra sintética com apóstrofo '' e barra \\ e texto $$',10001,'2026-11-20','${category}','fixed',null),
('${replacement}','${house}','${former}','${former}','expense','Compra corrigida sintética',8001,'2026-11-20','${category}','fixed',null),
('${reversal}','${house}','${former}','${former}','expense','Estorno sintético',10001,'2026-11-21','${category}','fixed','${original}');
insert into public.finance_shared_shares(event_id,household_id,user_id,amount_minor) values
('${original}','${house}','${a}',5001),('${original}','${house}','${former}',5000),
('${reversal}','${house}','${a}',5001),('${reversal}','${house}','${former}',5000),
('${replacement}','${house}','${a}',4001),('${replacement}','${house}','${former}',4000);
insert into public.finance_shared_replacements(original_event_id,replacement_event_id,reversal_event_id,household_id,created_by) values('${original}','${replacement}','${reversal}','${house}','${former}');
insert into public.finance_shared_events(id,household_id,created_by,payer_user_id,to_user_id,kind,description,amount_minor,occurred_on) values('${settlement}','${house}','${a}','${a}','${former}','settlement','Acerto sintético',1000,'2026-11-22');
delete from public.household_members where household_id='${house}' and user_id='${former}';
insert into public.household_members(household_id,user_id) values('${house}','${current}');
commit;`,
);
const doc = sharedFinanceBackupSchema.parse(read(source));
assert.equal(JSON.stringify(doc).includes("SENTINELA"), false);
const plan = prepareSharedRestore(doc);
assert.deepEqual(plan.identityUserIds.sort(), [a, former, current].sort());
assert.equal(plan.counts.events, 4);
exec(target, identities);
assert.match(
  exec(
    target,
    plan.sql.replace("begin;", "begin; set local gabio.restore_sandbox='off';"),
    true,
  ),
  /isolated_restore_only/,
);
const membersBefore = exec(
  target,
  `select jsonb_agg(to_jsonb(m) order by user_id) from public.household_members m where household_id='${house}'`,
);
// Failure after categories and events have been written must roll back everything,
// including temporary historical memberships and the final audit record.
exec(
  target,
  `create function public.backup_test_failure() returns trigger language plpgsql as $$begin raise exception 'synthetic_failure'; end$$;
create trigger backup_test_failure before insert on public.finance_shared_replacements for each row execute function public.backup_test_failure();`,
);
assert.match(exec(target, plan.sql, true), /synthetic_failure/);
assert.equal(
  exec(
    target,
    `select count(*) from public.finance_shared_events where household_id='${house}'`,
  ),
  "0",
);
assert.equal(
  exec(
    target,
    `select count(*) from public.finance_categories where household_id='${house}'`,
  ),
  "0",
);
assert.equal(
  exec(
    target,
    `select jsonb_agg(to_jsonb(m) order by user_id) from public.household_members m where household_id='${house}'`,
  ),
  membersBefore,
);
exec(
  target,
  "drop trigger backup_test_failure on public.finance_shared_replacements;drop function public.backup_test_failure()",
);
exec(target, plan.sql);
const restored = sharedFinanceBackupSchema.parse(read(target));
const projection = (container: string) =>
  JSON.parse(
    exec(
      container,
      actor(
        `select public.read_finance_sharing('{"month":"2026-11","offset":0}')`,
      ),
    )
      .split("\n")
      .at(-1)!,
  );
const sourceProjection = projection(source),
  restoredProjection = projection(target);
for (const key of ["expenseMinor", "ownShareMinor", "creditMinor", "entries"])
  assert.deepEqual(
    restoredProjection[key],
    sourceProjection[key],
    `restored projection ${key}`,
  );
for (const key of [
  "categories",
  "events",
  "shares",
  "replacements",
  "memberUserIds",
] as const)
  assert.deepEqual(restored[key], doc[key], `restored ${key}`);
assert.equal(
  exec(
    target,
    `select jsonb_agg(to_jsonb(m) order by user_id) from public.household_members m where household_id='${house}'`,
  ),
  membersBefore,
);
assert.equal(
  exec(
    target,
    `select count(*) from public.audit_log where household_id='${house}' and action='finance.shared_restore'`,
  ),
  "1",
);
assert.equal(exec(target, "select count(*) from public.outbox_events"), "0");
assert.equal(
  exec(
    target,
    `select count(*) from public.finance_cash_entries where household_id='${house}'`,
  ),
  "0",
);
assert.match(exec(target, plan.sql, true), /restore_target_not_empty/);
assert.equal(
  exec(
    target,
    `select count(*) from public.audit_log where household_id='${house}' and action='finance.shared_restore'`,
  ),
  "1",
);
exec(
  target,
  `set role authenticated;select set_config('request.jwt.claim.sub','${former}',false);select public.export_shared_finance()`,
  true,
);
assert.equal(
  exec(
    target,
    "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('finance_shared_events','finance_shared_shares','finance_shared_replacements','finance_cash_entries','finance_categories') and c.relrowsecurity",
  ),
  "5",
);
mkdirSync("test-results/finance-backup", { recursive: true });
writeFileSync(
  "test-results/finance-backup/synthetic-shared.json",
  JSON.stringify(doc),
);
console.log(
  "PASS: shared archive roundtrip, historical author, exact cents/references, RLS, late rollback, membership preservation and duplicate rejection.",
);
