import { describe, expect, it } from "vitest";
import { allocateSharedExpense, parseBrlMinor } from "./finance-sharing.js";
import type { SharedExpenseInput } from "@gabio/contracts";

const a = "11000000-0000-4000-8000-000000000001";
const b = "11000000-0000-4000-8000-000000000002";
const expense: SharedExpenseInput = {
  description: "Compra sintética",
  amountMinor: "10001",
  currencyCode: "BRL",
  occurredOn: "2026-11-20",
  categoryId: null,
  splitMethod: "equal",
  members: [
    { userId: b, value: "1" },
    { userId: a, value: "1" },
  ],
};
describe("shared expense allocation", () => {
  it("preserves cents and breaks ties by UUID independently of input order", () => {
    expect(allocateSharedExpense(expense)).toEqual([
      { userId: a, amountMinor: "5001" },
      { userId: b, amountMinor: "5000" },
    ]);
  });
  it("uses largest remainders for percentages", () => {
    expect(
      allocateSharedExpense({
        ...expense,
        amountMinor: "101",
        splitMethod: "percentage",
        members: [
          { userId: a, value: "3333" },
          { userId: b, value: "6667" },
        ],
      }),
    ).toEqual([
      { userId: a, amountMinor: "34" },
      { userId: b, amountMinor: "67" },
    ]);
  });
  it("accepts a zero share and preserves fixed values", () => {
    expect(
      allocateSharedExpense({
        ...expense,
        splitMethod: "fixed",
        members: [
          { userId: a, value: "0" },
          { userId: b, value: "10001" },
        ],
      }),
    ).toEqual([
      { userId: a, amountMinor: "0" },
      { userId: b, amountMinor: "10001" },
    ]);
  });
  it("preserves totals across varying amounts and weights", () => {
    for (const amount of ["1", "3", "10001", "99999999999"]) {
      for (const weight of [0, 1, 3333, 5000, 9999, 10000]) {
        const shares = allocateSharedExpense({
          ...expense,
          amountMinor: amount,
          splitMethod: "percentage",
          members: [
            { userId: a, value: String(weight) },
            { userId: b, value: String(10000 - weight) },
          ],
        });
        expect(
          shares.reduce(
            (total, share) => total + BigInt(share.amountMinor),
            0n,
          ),
        ).toBe(BigInt(amount));
      }
    }
  });
});
describe("BRL input", () => {
  it("parses exact cents and both decimal separators", () => {
    expect(parseBrlMinor("123,45")).toBe("12345");
    expect(parseBrlMinor("0.01")).toBe("1");
    expect(parseBrlMinor("999999999,99")).toBe("99999999999");
  });
  it("rejects rounding, exponent notation, signs, zero and ambiguous thousands", () => {
    for (const amount of [
      "1,001",
      "1e2",
      "-1",
      "0",
      "1.234,56",
      "NaN",
      "1000000000",
    ])
      expect(() => parseBrlMinor(amount)).toThrow();
  });
});
