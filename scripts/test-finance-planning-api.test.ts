// @vitest-environment node
// Opt-in only: the hard-coded isolated QA stack must be running. No hosted access.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

it.skipIf(process.env.GABIO_FINANCE_ISOLATED_API !== "1")(
  "validates real planning RPC responses through the application gateway",
  async () => {
    const container = "supabase_db_gabio-finance-review";
    const authEnv: string[] = JSON.parse(
      execFileSync(
        "docker",
        [
          "inspect",
          "--format",
          "{{json .Config.Env}}",
          "supabase_auth_gabio-finance-review",
        ],
        { encoding: "utf8", windowsHide: true },
      ),
    );
    const secret = authEnv
      .find((v) => v.startsWith("GOTRUE_JWT_SECRET="))
      ?.slice("GOTRUE_JWT_SECRET=".length);
    if (!secret) throw new Error("Isolated QA JWT configuration unavailable");
    function token(role: string, sub?: string) {
      const encode = (v: unknown) =>
        Buffer.from(JSON.stringify(v)).toString("base64url");
      const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role, sub, aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 600 })}`;
      return `${body}.${createHmac("sha256", secret!).update(body).digest("base64url")}`;
    }
    const a = randomUUID(),
      b = randomUUID(),
      h = randomUUID();
    execFileSync(
      "docker",
      [
        "exec",
        "-i",
        container,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      {
        input: `insert into auth.users(id,email,raw_user_meta_data) values('${a}','api-${a}@example.test','{"display_name":"Pessoa A"}'),('${b}','api-${b}@example.test','{"display_name":"Pessoa B"}');insert into public.households(id,name,created_by) values('${h}','Casa API sintética','${a}');insert into public.household_members(household_id,user_id,role) values('${h}','${a}','owner'),('${h}','${b}','member');`,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    const status = JSON.parse(
      execFileSync(
        process.execPath,
        [
          fileURLToPath(
            new URL(
              "../node_modules/supabase/dist/supabase.js",
              import.meta.url,
            ),
          ),
          "status",
          "--workdir",
          process.env.GABIO_FINANCE_QA_WORKDIR ?? "tmp/finance-review-supabase",
          "-o",
          "json",
        ],
        {
          encoding: "utf8",
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
        },
      ),
    );
    const url = "http://127.0.0.1:55321",
      anon = status.ANON_KEY,
      access = token("authenticated", a);
    if (!anon) throw new Error("Isolated QA API configuration unavailable");
    vi.stubEnv("VITE_SUPABASE_URL", url);
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", anon);
    vi.resetModules();
    try {
      const { SupabaseGateway } =
        await import("../apps/web/src/lib/supabase-gateway.js");
      const gateway = new SupabaseGateway();
      const client = createClient(url, anon, {
        accessToken: async () => access,
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      Object.defineProperty(gateway, "client", { value: client });
      const initial = await gateway.readFinancePlanning({ month: "2026-01" });
      expect(initial.items).toEqual([]);
      expect(initial.budgetMinor).toBeNull();
      const forecast = await gateway.prepareFinancePlanning({
        schemaVersion: 1,
        commandId: randomUUID(),
        type: "create_plan",
        payload: {
          description: "Internet API sintética",
          amountMinor: "10001",
          dueOn: "2026-01-31",
          cadence: "monthly",
          count: 1,
          categoryId: null,
        },
      });
      expect(forecast.review.cadence).toBe("monthly");
      expect(forecast.review.count).toBe(1);
      const confirmation = {
        commandId: forecast.commandId,
        proposalId: forecast.proposalId,
        confirmationHash: forecast.commandHash,
      };
      await gateway.confirmFinancePlanning(confirmation);
      expect(
        (await gateway.confirmFinancePlanning(confirmation)).replayed,
      ).toBe(true);
      const planned = await gateway.readFinancePlanning({ month: "2026-02" });
      expect(planned.items[0]!.dueOn).toBe("2026-02-28");
      expect(planned.realizedMinor).toBe("0");
      const payment = await gateway.prepareFinancePlanning({
        schemaVersion: 1,
        commandId: randomUUID(),
        type: "pay_plan",
        payload: {
          planId: planned.items[0]!.planId,
          expectedVersion: 1,
          dueOn: "2026-02-28",
          occurredOn: "2026-02-28",
          amountMinor: "10001",
          splitMethod: "equal",
          members: [
            { userId: a, value: "1" },
            { userId: b, value: "1" },
          ],
        },
      });
      expect(
        payment.review.sharing?.shares.reduce(
          (sum, s) => sum + BigInt(s.amountMinor),
          0n,
        ),
      ).toBe(10001n);
      await gateway.confirmFinancePlanning({
        commandId: payment.commandId,
        proposalId: payment.proposalId,
        confirmationHash: payment.commandHash,
      });
      const paid = await gateway.readFinancePlanning({ month: "2026-02" });
      expect(paid.realizedMinor).toBe("10001");
      expect(paid.plannedMinor).toBe("0");
      expect(paid.items[0]!.eventId).not.toBeNull();
      expect(
        (await gateway.readFinanceSharing({ month: "2026-02", offset: 0 }))
          .expenseMinor,
      ).toBe("10001");
      const budget = await gateway.prepareFinancePlanning({
        schemaVersion: 1,
        commandId: randomUUID(),
        type: "set_household_budget",
        payload: { month: "2026-02", amountMinor: "50000", expectedVersion: 0 },
      });
      await gateway.confirmFinancePlanning({
        commandId: budget.commandId,
        proposalId: budget.proposalId,
        confirmationHash: budget.commandHash,
      });
      expect(
        (await gateway.readFinancePlanning({ month: "2026-02" })).budgetMinor,
      ).toBe("50000");
    } finally {
      vi.unstubAllEnvs();
    }
  },
  30000,
);
