import { describe, expect, it } from "vitest";
import {
  planningCommandSchema,
  planningOverviewSchema,
} from "./finance-planning.js";
const command = {
  schemaVersion: 1,
  commandId: "11000000-0000-4000-8000-000000000001",
  type: "create_plan",
  payload: {
    description: "Conta sintética",
    amountMinor: "10001",
    dueOn: "2026-01-31",
    cadence: "installments",
    count: 3,
    categoryId: null,
  },
};
describe("household planning contracts", () => {
  it("preserves exact monetary strings", () =>
    expect(planningCommandSchema.parse(command).payload).toMatchObject({
      amountMinor: "10001",
    }));
  it("rejects zero installments and invalid money representations", () => {
    for (const amountMinor of ["0", "1", "1e4", "100.01", "100000000000"]) {
      expect(
        planningCommandSchema.safeParse({
          ...command,
          payload: { ...command.payload, amountMinor },
        }).success,
      ).toBe(false);
    }
  });
  it("rejects invalid dates, unknown identities and accounts", () => {
    for (const payload of [
      { ...command.payload, dueOn: "2026-02-30" },
      { ...command.payload, householdId: command.commandId },
      { ...command.payload, accountId: command.commandId },
    ])
      expect(
        planningCommandSchema.safeParse({ ...command, payload }).success,
      ).toBe(false);
  });
  it("rejects indefinite installment counts and repeated single occurrences", () => {
    for (const payload of [
      { ...command.payload, count: 121 },
      { ...command.payload, cadence: "once", count: 2 },
    ])
      expect(
        planningCommandSchema.safeParse({ ...command, payload }).success,
      ).toBe(false);
  });
  it("never substitutes zero for a missing planning response", () =>
    expect(planningOverviewSchema.safeParse({}).success).toBe(false));
});
