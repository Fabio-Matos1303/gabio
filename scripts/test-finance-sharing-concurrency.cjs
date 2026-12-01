// Synthetic data only; intentionally restricted to this isolated test container.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const run = promisify(execFile);
const container = "gabio-finance-qa";
const a = randomUUID(),
  b = randomUUID(),
  h = randomUUID();
const sql = async (statement) =>
  (
    await run("docker", [
      "exec",
      container,
      "psql",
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
const literal = (value) =>
  `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const asActor = (actor, statement) =>
  sql(
    `set role authenticated; select set_config('request.jwt.claim.sub','${actor}',false); ${statement}`,
  );
const prepare = async (actor, command) =>
  JSON.parse(
    (
      await asActor(
        actor,
        `select public.prepare_finance_sharing(${literal(command)})`,
      )
    )
      .split("\n")
      .at(-1),
  );
const confirm = async (actor, proposal) =>
  JSON.parse(
    (
      await asActor(
        actor,
        `select public.confirm_finance_sharing('${proposal.commandId}','${proposal.proposalId}','${proposal.commandHash}')`,
      )
    )
      .split("\n")
      .at(-1),
  );
const command = (type, payload, commandId = randomUUID()) => ({
  schemaVersion: 2,
  commandId,
  type,
  payload,
});

(async () => {
  await sql(`insert into auth.users(id,email,raw_user_meta_data) values('${a}','${a}@example.test','{"display_name":"Pessoa A"}'),('${b}','${b}@example.test','{"display_name":"Pessoa B"}');
    insert into public.households(id,name,created_by) values('${h}','Casa sintética concorrente','${a}');
    insert into public.household_members(household_id,user_id,role) values('${h}','${a}','owner'),('${h}','${b}','member');`);
  const date = (
    await sql("select (now() at time zone 'America/Bahia')::date")
  ).trim();
  const expense = await prepare(
    a,
    command("create_shared_expense", {
      description: "Compra concorrente sintética",
      amountMinor: "30000",
      currencyCode: "BRL",
      occurredOn: date,
      categoryId: null,
      splitMethod: "equal",
      members: [
        { userId: a, value: "1" },
        { userId: b, value: "1" },
      ],
    }),
  );
  const duplicate = await Promise.all([
    confirm(a, expense),
    confirm(a, expense),
  ]);
  assert.equal(duplicate.filter((result) => result.replayed).length, 1);
  assert.equal(duplicate[0].eventId, duplicate[1].eventId);
  assert.equal(
    await sql(
      `select count(*) from public.finance_shared_events where household_id='${h}'`,
    ),
    "1",
  );
  const settlementPayload = {
    toUserId: a,
    amountMinor: "6000",
    currencyCode: "BRL",
    occurredOn: date,
  };
  const proposals = await Promise.all([
    prepare(b, command("create_settlement", settlementPayload)),
    prepare(b, command("create_settlement", settlementPayload)),
  ]);
  const results = await Promise.allSettled(
    proposals.map((proposal) => confirm(b, proposal)),
  );
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.match(
    results.find((result) => result.status === "rejected").reason.stderr,
    /40001/,
  );
  assert.equal(
    await sql(`select app_private.sharing_credit('${h}','${b}','${date}')`),
    "-9000",
  );
  await sql(
    `update app_private.finance_sharing_proposals set expires_at=now()-interval '1 hour' where id='${expense.proposalId}'`,
  );
  assert.equal((await confirm(a, expense)).replayed, true);
  const reused = await prepare(
    a,
    command(
      "create_shared_expense",
      {
        description: "Outra compra sintética",
        amountMinor: "100",
        currencyCode: "BRL",
        occurredOn: date,
        categoryId: null,
        splitMethod: "equal",
        members: [
          { userId: a, value: "1" },
          { userId: b, value: "1" },
        ],
      },
      expense.commandId,
    ),
  );
  await assert.rejects(confirm(a, reused), (error) =>
    /idempotency_conflict/.test(error.stderr),
  );
  console.log(
    "PASS: concurrent replay, stale settlement serialization, receipt after expiration and conflicting idempotency key.",
  );
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
