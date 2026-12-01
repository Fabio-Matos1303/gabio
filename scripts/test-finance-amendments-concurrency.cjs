// Synthetic integration test, restricted to its own isolated container.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const run = promisify(execFile),
  container = "gabio-finance-amendment-race-qa";
const a = randomUUID(),
  b = randomUUID(),
  house = randomUUID(),
  accountA = randomUUID(),
  accountB = randomUUID();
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
const json = (value) =>
  `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const actor = async (user, statement) =>
  (
    await sql(
      `set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);${statement}`,
    )
  )
    .split("\n")
    .at(-1);
const prepare = async (user, version, type, payload) =>
  JSON.parse(
    await actor(
      user,
      `select public.${version === 3 ? "prepare_finance_amendment" : "prepare_finance_sharing"}(${json({ schemaVersion: version, commandId: randomUUID(), type, payload })})`,
    ),
  );
const confirm = async (user, version, p) =>
  JSON.parse(
    await actor(
      user,
      `select public.${version === 3 ? "confirm_finance_amendment" : "confirm_finance_sharing"}('${p.commandId}','${p.proposalId}','${p.commandHash}')`,
    ),
  );
const oneWinner = (results, code) => {
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    results.find((r) => r.status === "rejected").reason.stderr,
    new RegExp(code),
  );
  return results.findIndex((r) => r.status === "fulfilled");
};
(async () => {
  await sql(
    `insert into auth.users(id,email,raw_user_meta_data) values('${a}','${a}@example.test','{"display_name":"Pessoa A"}'),('${b}','${b}@example.test','{"display_name":"Pessoa B"}');insert into public.households(id,name,created_by) values('${house}','Casa sintética de concorrência','${a}');insert into public.household_members(household_id,user_id,role) values('${house}','${a}','owner'),('${house}','${b}','member');insert into public.financial_accounts(id,household_id,owner_user_id,created_by,visibility,name,account_type) values('${accountA}','${house}','${a}','${a}','private','Conta A','checking'),('${accountB}','${house}','${b}','${b}','private','Conta B','checking');`,
  );
  const date = await sql("select (now() at time zone 'America/Bahia')::date");
  const expense = (amount) => ({
    description: "Compra sintética concorrente",
    amountMinor: amount,
    currencyCode: "BRL",
    occurredOn: date,
    categoryId: null,
    splitMethod: "equal",
    members: [
      { userId: a, value: "1" },
      { userId: b, value: "1" },
    ],
  });
  const first = await confirm(
    a,
    2,
    await prepare(a, 2, "create_shared_expense", expense("30000")),
  );
  const link = await prepare(a, 3, "link_own_cash_payment", {
    eventId: first.eventId,
    accountId: accountA,
  });
  const reverse = await prepare(a, 2, "reverse_shared_event", {
    eventId: first.eventId,
    reason: "Cancelamento sintético",
  });
  const race = await Promise.allSettled([
    confirm(a, 3, link),
    confirm(a, 2, reverse),
  ]);
  assert.equal(race[1].status, "fulfilled");
  if (race[0].status === "rejected")
    assert.match(race[0].reason.stderr, /40001|42501/);
  assert.equal(
    await sql(
      `select coalesce(sum(case direction when 'income' then amount_minor else -amount_minor end),0) from public.finance_cash_entries where household_id='${house}' and event_id='${first.eventId}'`,
    ),
    "0",
  );
  const next = await confirm(
    a,
    2,
    await prepare(a, 2, "create_shared_expense", expense("10000")),
  );
  const links = await Promise.all([
    prepare(a, 3, "link_own_cash_payment", {
      eventId: next.eventId,
      accountId: accountA,
    }),
    prepare(a, 3, "link_own_cash_payment", {
      eventId: next.eventId,
      accountId: accountA,
    }),
  ]);
  const linkRace = await Promise.allSettled(links.map((p) => confirm(a, 3, p)));
  const linkWinner = oneWinner(linkRace, "42501");
  const replays = await Promise.all([
    confirm(a, 3, links[linkWinner]),
    confirm(a, 3, links[linkWinner]),
  ]);
  assert(replays.every((r) => r.replayed));
  const amounts = ["12000", "14000"];
  const replacements = await Promise.all(
    amounts.map((amount) =>
      prepare(a, 3, "replace_shared_expense", {
        eventId: next.eventId,
        reason: "Correção sintética concorrente",
        expense: expense(amount),
        paymentAccountId: accountA,
      }),
    ),
  );
  const replaceRace = await Promise.allSettled(
    replacements.map((p) => confirm(a, 3, p)),
  );
  const winner = oneWinner(replaceRace, "40001");
  assert.equal(
    await sql(
      `select count(*) from public.finance_shared_replacements where household_id='${house}'`,
    ),
    "1",
  );
  assert.equal(
    await sql(
      `select count(*) from public.finance_cash_entries where household_id='${house}' and event_id='${next.eventId}'`,
    ),
    "2",
  );
  const cash = JSON.parse(
    await actor(
      a,
      `select public.read_finance_cash(${json({ month: date.slice(0, 7), offset: 0 })})`,
    ),
  );
  assert.equal(cash.netMinor, `-${amounts[winner]}`);
  const settlement = await confirm(
    b,
    2,
    await prepare(b, 2, "create_settlement", {
      toUserId: a,
      amountMinor: "2000",
      currencyCode: "BRL",
      occurredOn: date,
    }),
  );
  const bLink = await confirm(
    b,
    3,
    await prepare(b, 3, "link_own_cash_payment", {
      eventId: settlement.eventId,
      accountId: accountB,
    }),
  );
  await confirm(
    b,
    2,
    await prepare(b, 2, "reverse_shared_event", {
      eventId: settlement.eventId,
      reason: "Acerto sintético cancelado",
    }),
  );
  const reconciles = await Promise.all([
    prepare(b, 3, "reconcile_own_cash_payment", {
      cashEntryId: bLink.resultId,
      reason: "Devolução sintética",
    }),
    prepare(b, 3, "reconcile_own_cash_payment", {
      cashEntryId: bLink.resultId,
      reason: "Outra devolução sintética",
    }),
  ]);
  oneWinner(
    await Promise.allSettled(reconciles.map((p) => confirm(b, 3, p))),
    "42501",
  );
  const bCash = JSON.parse(
    await actor(
      b,
      `select public.read_finance_cash(${json({ month: date.slice(0, 7), offset: 0 })})`,
    ),
  );
  assert.equal(bCash.netMinor, "0");
  console.log(
    "PASS: link versus reversal, competing links, parallel replay, competing atomic corrections and competing own reconciliations.",
  );
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
