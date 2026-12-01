import { describe, expect, it } from "vitest";
import {
  sharingCommandSchema,
  sharedExpenseInputSchema,
} from "./finance-sharing.js";
const payload = {
  description: "Compra sintética",
  amountMinor: "10001",
  currencyCode: "BRL",
  occurredOn: "2026-11-20",
  categoryId: null,
  splitMethod: "equal",
  members: [
    { userId: "11000000-0000-4000-8000-000000000001", value: "1" },
    { userId: "11000000-0000-4000-8000-000000000002", value: "1" },
  ],
};
describe("sharing command boundary", () => {
  it("accepts a strict v2 expense", () => {
    expect(
      sharingCommandSchema.safeParse({
        schemaVersion: 2,
        commandId: crypto.randomUUID(),
        type: "create_shared_expense",
        payload,
      }).success,
    ).toBe(true);
  });
  it("rejects actor selection, private account references and unknown keys", () => {
    for (const key of ["actorUserId", "householdId", "accountId", "sql"])
      expect(
        sharedExpenseInputSchema.safeParse({
          ...payload,
          [key]: crypto.randomUUID(),
        }).success,
      ).toBe(false);
  });
  it("returns validation failure instead of throwing on malformed money", () => {
    for (const amountMinor of ["invalid", "1.1", "-1", "", "100000000000"])
      expect(
        sharedExpenseInputSchema.safeParse({
          ...payload,
          amountMinor,
          splitMethod: "fixed",
        }).success,
      ).toBe(false);
    expect(
      sharedExpenseInputSchema.safeParse({
        ...payload,
        members: [
          { ...payload.members[0], value: "invalid" },
          payload.members[1],
        ],
      }).success,
    ).toBe(false);
  });
  it("rejects duplicate participants, invalid dates and incorrect percentages", () => {
    expect(
      sharedExpenseInputSchema.safeParse({
        ...payload,
        members: [payload.members[0], payload.members[0]],
      }).success,
    ).toBe(false);
    expect(
      sharedExpenseInputSchema.safeParse({
        ...payload,
        occurredOn: "2026-02-30",
      }).success,
    ).toBe(false);
    expect(
      sharedExpenseInputSchema.safeParse({
        ...payload,
        splitMethod: "percentage",
      }).success,
    ).toBe(false);
  });
});
