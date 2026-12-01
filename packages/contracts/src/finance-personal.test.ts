import { describe, expect, it } from "vitest";
import {
  personalFinanceQuerySchema,
  personalFinanceEntrySchema,
} from "./finance-personal.js";
describe("personal finance boundaries", () => {
  it("defaults and validates bounded list queries", () => {
    expect(personalFinanceQuerySchema.parse({ month: "2026-11" })).toEqual({
      month: "2026-11",
      offset: 0,
      kind: "all",
      search: "",
    });
    for (const extra of [
      { month: "2026-13" },
      { offset: -1 },
      { search: "a".repeat(121) },
      { kind: "sql" },
      { actorUserId: crypto.randomUUID() },
    ])
      expect(
        personalFinanceQuerySchema.safeParse({ month: "2026-11", ...extra })
          .success,
      ).toBe(false);
  });
  it("keeps amounts as exact strings including legacy bigint values and signed corrections", () => {
    const entry = {
      id: crypto.randomUUID(),
      source: "personal",
      description: "Sintético",
      kind: "expense",
      amountMinor: "9007199254740993",
      effectMinor: "-9007199254740993",
      occurredOn: "2026-11-28",
      recordedOn: "2026-11-28",
      categoryName: null,
      accountId: crypto.randomUUID(),
      accountName: "Conta sintética",
      reversalOfId: crypto.randomUUID(),
      reversed: false,
    };
    expect(personalFinanceEntrySchema.parse(entry).effectMinor).toBe(
      "-9007199254740993",
    );
    expect(
      personalFinanceEntrySchema.safeParse({
        ...entry,
        amountMinor: Number("9007199254740993"),
      }).success,
    ).toBe(false);
    expect(
      personalFinanceEntrySchema.safeParse({
        ...entry,
        occurredOn: "2026-02-30",
      }).success,
    ).toBe(false);
  });
});
