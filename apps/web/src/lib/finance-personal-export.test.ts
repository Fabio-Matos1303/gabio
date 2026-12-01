import { describe, expect, it, vi } from "vitest";
import type {
  PersonalFinanceEntry,
  PersonalFinanceOverview,
} from "@gabio/contracts";
import {
  exportPersonalFinanceMonth,
  personalFinanceReportSchema,
} from "./finance-personal-export.js";
const entry = (id = crypto.randomUUID()): PersonalFinanceEntry => ({
  id,
  source: "personal",
  description: "Receita sintética",
  kind: "income",
  amountMinor: "1",
  effectMinor: "1",
  occurredOn: "2026-11-20",
  recordedOn: "2026-11-20",
  categoryName: null,
  accountId: crypto.randomUUID(),
  accountName: "Conta sintética",
  reversalOfId: null,
  reversed: false,
});
const data = (
  entries: PersonalFinanceEntry[],
  overrides: Partial<PersonalFinanceOverview> = {},
): PersonalFinanceOverview => ({
  schemaVersion: 2,
  actorUserId: "11000000-0000-4000-8000-000000000001",
  month: "2026-11",
  snapshotToken: "a".repeat(64),
  incomeMinor: String(entries.length),
  privateExpenseMinor: "0",
  sharedExpenseMinor: "0",
  expenseMinor: "0",
  resultMinor: String(entries.length),
  creditMinor: "0",
  entries,
  hasMore: false,
  accounts: [],
  categories: [],
  ...overrides,
});
describe("personal monthly reports", () => {
  it("exports all pages from one authorized snapshot with reconciled exact totals", async () => {
    const entries = Array.from({ length: 31 }, () => entry());
    const read = vi
      .fn()
      .mockResolvedValueOnce(
        data(entries.slice(0, 30), {
          incomeMinor: "31",
          resultMinor: "31",
          hasMore: true,
        }),
      )
      .mockResolvedValueOnce(
        data(entries.slice(30), { incomeMinor: "31", resultMinor: "31" }),
      );
    const report = personalFinanceReportSchema.parse(
      JSON.parse(await exportPersonalFinanceMonth("2026-11", read)),
    );
    expect(report.entries).toHaveLength(31);
    expect(report.summary.incomeMinor).toBe("31");
    expect(read.mock.calls[1]![0]).toMatchObject({
      offset: 30,
      kind: "all",
      search: "",
    });
  });
  it("aborts if a later page belongs to a changed snapshot or another actor", async () => {
    for (const change of [
      { snapshotToken: "b".repeat(64) },
      { actorUserId: crypto.randomUUID() },
    ]) {
      const read = vi
        .fn()
        .mockResolvedValueOnce(
          data(
            Array.from({ length: 30 }, () => entry()),
            { hasMore: true },
          ),
        )
        .mockResolvedValueOnce(data([entry()], change));
      await expect(exportPersonalFinanceMonth("2026-11", read)).rejects.toThrow(
        "histórico mudou",
      );
    }
  });
  it("rejects partial, duplicated or inconsistent reports", async () => {
    await expect(
      exportPersonalFinanceMonth(
        "2026-11",
        vi.fn().mockResolvedValue(data([entry()], { hasMore: true })),
      ),
    ).rejects.toThrow("paginação");
    const same = entry();
    await expect(
      exportPersonalFinanceMonth(
        "2026-11",
        vi.fn().mockResolvedValue(data([same, same])),
      ),
    ).rejects.toThrow("paginação");
    await expect(
      exportPersonalFinanceMonth(
        "2026-11",
        vi.fn().mockResolvedValue(data([entry()], { incomeMinor: "99" })),
      ),
    ).rejects.toThrow("totais");
  });
  it("preserves integer precision beyond Number safe range", async () => {
    const row = {
      ...entry(),
      amountMinor: "9007199254740993",
      effectMinor: "9007199254740993",
    };
    const report = JSON.parse(
      await exportPersonalFinanceMonth(
        "2026-11",
        vi.fn().mockResolvedValue(
          data([row], {
            incomeMinor: row.amountMinor,
            resultMinor: row.amountMinor,
          }),
        ),
      ),
    );
    expect(report.summary.incomeMinor).toBe("9007199254740993");
    expect(report.entries[0].amountMinor).toBe("9007199254740993");
  });
});
