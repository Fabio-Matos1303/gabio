import { describe, expect, it } from "vitest";
import { financeAmendmentCommandSchema } from "./finance-amendments.js";
describe("private amendment boundaries", () => {
  const base = {
    schemaVersion: 3,
    commandId: "11000000-0000-4000-8000-000000000001",
    type: "link_own_cash_payment",
    payload: {
      eventId: "22000000-0000-4000-8000-000000000001",
      accountId: "33000000-0000-4000-8000-000000000001",
    },
  };
  it("validates own account reference without permitting owner or money selection", () => {
    expect(financeAmendmentCommandSchema.safeParse(base).success).toBe(true);
    for (const key of ["ownerUserId", "amountMinor", "householdId", "sql"])
      expect(
        financeAmendmentCommandSchema.safeParse({
          ...base,
          payload: { ...base.payload, [key]: "invalid" },
        }).success,
      ).toBe(false);
  });
  it("rejects invalid protocol, identifiers and incomplete correction", () => {
    expect(
      financeAmendmentCommandSchema.safeParse({ ...base, schemaVersion: 2 })
        .success,
    ).toBe(false);
    expect(
      financeAmendmentCommandSchema.safeParse({
        ...base,
        payload: { ...base.payload, accountId: "invalid" },
      }).success,
    ).toBe(false);
    expect(
      financeAmendmentCommandSchema.safeParse({
        ...base,
        type: "replace_shared_expense",
      }).success,
    ).toBe(false);
  });
});
