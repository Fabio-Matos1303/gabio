// Fixed isolated QA container; all identities and finance data are synthetic.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const run = promisify(execFile),
  container = "gabio-finance-amendment-race-qa";
const a = randomUUID(),
  b = randomUUID(),
  h = randomUUID();
const sql = async (statement) =>
  (
    await run("docker", [
      "exec",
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
      "-v",
      "VERBOSITY=verbose",
      "-Atq",
      "-c",
      statement,
    ])
  ).stdout.trim();
const actor = async (user, statement) =>
  (
    await sql(
      `set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);${statement}`,
    )
  )
    .split("\n")
    .at(-1);
const json = (value) =>
  `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const prepare = async (user, other, version, share) =>
  JSON.parse(
    await actor(
      user,
      `select public.prepare_finance_split_preference(${json({ schemaVersion: 1, commandId: randomUUID(), type: "set_own_split_preference", payload: { expectedVersion: version, otherUserId: other, splitMethod: "percentage", ownBasisPoints: share } })})`,
    ),
  );
const confirm = async (user, p) =>
  JSON.parse(
    await actor(
      user,
      `select public.confirm_finance_split_preference('${p.commandId}','${p.proposalId}','${p.commandHash}')`,
    ),
  );
(async () => {
  await sql(
    `insert into auth.users(id,email,raw_user_meta_data) values('${a}','${a}@example.test','{"display_name":"Pessoa A"}'),('${b}','${b}@example.test','{"display_name":"Pessoa B"}');insert into public.households(id,name,created_by) values('${h}','Casa preferência sintética','${a}');insert into public.household_members(household_id,user_id,role) values('${h}','${a}','owner'),('${h}','${b}','member');`,
  );
  const pair = await Promise.all([
    prepare(a, b, 0, 6001),
    prepare(a, b, 0, 3001),
  ]);
  const result = await Promise.allSettled(pair.map((p) => confirm(a, p)));
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    result.find((r) => r.status === "rejected").reason.stderr,
    /40001/,
  );
  const winner = pair[result.findIndex((r) => r.status === "fulfilled")];
  const replays = await Promise.all([confirm(a, winner), confirm(a, winner)]);
  assert(replays.every((r) => r.replayed));
  const query = {
    month: "2026-11",
    kind: "all",
    categoryId: null,
    payerUserId: null,
    status: "all",
    search: "",
    cursor: null,
  };
  const before = JSON.parse(
    await actor(a, `select public.read_finance_household(${json(query)})`),
  ).snapshotToken;
  const independent = await prepare(b, a, 0, 7000);
  await confirm(b, independent);
  const after = JSON.parse(
    await actor(a, `select public.read_finance_household(${json(query)})`),
  ).snapshotToken;
  assert.equal(before, after);
  assert.equal(
    await sql(
      `select count(*) from public.audit_log where household_id='${h}' and action='finance.split_preference'`,
    ),
    "2",
  );
  assert.equal(
    await sql(
      `select count(*) from public.finance_shared_events where household_id='${h}'`,
    ),
    "0",
  );
  console.log(
    "PASS: one winner for competing versions, parallel replay, independent owners, unchanged shared token and single audit per confirmed preference.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
