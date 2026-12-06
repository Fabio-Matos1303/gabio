// Run only against the dedicated, disposable finance review database.
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
function sql(input) {
  return new Promise((resolve) => {
    const p = spawn(
      "docker",
      [
        "exec",
        "-i",
        "supabase_db_gabio-finance-review",
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-At",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      { windowsHide: true },
    );
    let out = "",
      err = "";
    p.stdout.on("data", (s) => (out += s));
    p.stderr.on("data", (s) => (err += s));
    p.on("exit", (code) => resolve({ code, out, err }));
    p.stdin.end(input);
  });
}
const a = "f1100000-0000-4000-8000-000000000001",
  b = "f1100000-0000-4000-8000-000000000002",
  h = "f1200000-0000-4000-8000-000000000001",
  id = "f1300000-0000-4000-8000-000000000001";
const role = `set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`;
(async () => {
  const fixture = await sql(
    `insert into auth.users(id,email,raw_user_meta_data) values('${a}','race-plan-a@example.test','{"display_name":"Pessoa A"}'),('${b}','race-plan-b@example.test','{"display_name":"Pessoa B"}');insert into public.households(id,name,created_by) values('${h}','Casa de concorrência sintética','${a}');insert into public.household_members(household_id,user_id,role) values('${h}','${a}','owner'),('${h}','${b}','member');insert into public.finance_household_plans(id,household_id,created_by,description,amount_minor,due_on,cadence,installment_count) values('${id}','${h}','${a}','Conta da disputa sintética',10001,'2026-01-01','once',1);`,
  );
  assert.equal(fixture.code, 0, fixture.err);
  async function prepare() {
    const r = await sql(
      `${role}select public.prepare_finance_planning(jsonb_build_object('schemaVersion',1,'commandId',extensions.gen_random_uuid(),'type','pay_plan','payload',jsonb_build_object('planId','${id}','expectedVersion',1,'dueOn','2026-01-01','occurredOn','2026-01-01','amountMinor','10001','splitMethod','equal','members',jsonb_build_array(jsonb_build_object('userId','${a}','value','1'),jsonb_build_object('userId','${b}','value','1')))));`,
    );
    assert.equal(r.code, 0, r.err);
    return JSON.parse(r.out.trim().split("\n").at(-1));
  }
  const one = await prepare(),
    two = await prepare();
  function confirm(p) {
    return sql(
      `begin;${role}select public.confirm_finance_planning('${p.commandId}','${p.proposalId}','${p.commandHash}');select pg_sleep(0.2);commit;`,
    );
  }
  const outcomes = await Promise.all([confirm(one), confirm(two)]);
  assert.equal(outcomes.filter((r) => r.code === 0).length, 1);
  assert.match(outcomes.find((r) => r.code !== 0).err, /stale_review/);
  const counts = await sql(
    `select (select count(*) from public.finance_shared_events where household_id='${h}')||'|'||(select count(*) from public.finance_plan_payments where household_id='${h}')||'|'||(select count(*) from app_private.finance_planning_receipts where household_id='${h}');`,
  );
  assert.equal(counts.out.trim(), "1|1|1");
  const winner = outcomes[0].code === 0 ? one : two;
  assert.equal((await confirm(winner)).code, 0);
  console.log(
    "Two simultaneous confirmations: one winner, one stale review, one expense, one payment link, one receipt; winner replay succeeded.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
