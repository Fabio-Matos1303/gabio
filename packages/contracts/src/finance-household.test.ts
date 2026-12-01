import { describe, expect, it } from "vitest";
import {
  householdFinanceQuerySchema,
  splitPreferenceCommandSchema,
  splitPreferenceSchema,
} from "./finance-household.js";
const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002";
const query = {
  month: "2026-11",
  kind: "all",
  categoryId: null,
  payerUserId: null,
  status: "all",
  search: "",
  cursor: null,
};
const command = {
  schemaVersion: 1,
  commandId: a,
  type: "set_own_split_preference",
  payload: {
    expectedVersion: 0,
    otherUserId: b,
    splitMethod: "percentage",
    ownBasisPoints: 6001,
  },
};
describe("household finance contracts", () => {
  it("validates complete filters and strict cursors", () => {
    expect(householdFinanceQuerySchema.safeParse(query).success).toBe(true);
    for (const value of [
      { ...query, accountId: a },
      { ...query, kind: null },
      { ...query, search: "x".repeat(121) },
      {
        ...query,
        cursor: { date: "2026-02-30", id: a, token: "a".repeat(64) },
      },
    ])
      expect(householdFinanceQuerySchema.safeParse(value).success).toBe(false);
  });
  it("supports exact preference endpoints and rejects inconsistent equal split", () => {
    for (const ownBasisPoints of [0, 6001, 10000])
      expect(
        splitPreferenceCommandSchema.safeParse({
          ...command,
          payload: { ...command.payload, ownBasisPoints },
        }).success,
      ).toBe(true);
    for (const ownBasisPoints of [-1, 10001, 60.01, "6000"])
      expect(
        splitPreferenceCommandSchema.safeParse({
          ...command,
          payload: { ...command.payload, ownBasisPoints },
        }).success,
      ).toBe(false);
    expect(
      splitPreferenceCommandSchema.safeParse({
        ...command,
        payload: { ...command.payload, splitMethod: "equal" },
      }).success,
    ).toBe(false);
  });
  it("rejects actor injection, fixed defaults and invalid versions", () => {
    for (const value of [
      { ...command, actorId: a },
      { ...command, payload: { ...command.payload, splitMethod: "fixed" } },
      { ...command, payload: { ...command.payload, expectedVersion: -1 } },
      { ...command, payload: { ...command.payload, ownerUserId: a } },
    ])
      expect(splitPreferenceCommandSchema.safeParse(value).success).toBe(false);
    expect(
      splitPreferenceSchema.safeParse({
        schemaVersion: 1,
        actorUserId: a,
        otherUserId: null,
        version: 0,
        splitMethod: "equal",
        ownBasisPoints: 5000,
        applicable: false,
      }).success,
    ).toBe(true);
  });
});
