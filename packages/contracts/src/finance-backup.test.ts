import { describe, expect, it } from "vitest";
import { sharedFinanceBackupSchema } from "./finance-backup.js";

const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002";
const e = "22000000-0000-4000-8000-000000000001",
  r = "22000000-0000-4000-8000-000000000002";
const now = "2026-11-30T12:00:00Z";
function archive() {
  return {
    format: "gabio.finance.shared",
    schemaVersion: 2,
    currencyUnit: "minor",
    householdId: e,
    exportedBy: a,
    exportedAt: now,
    memberUserIds: [a, b],
    categories: [],
    events: [
      {
        id: e,
        created_by: a,
        payer_user_id: a,
        to_user_id: null,
        kind: "expense",
        description: "Compra sintética",
        amount_minor: "10001",
        currency_code: "BRL",
        occurred_on: "2026-11-30",
        category_id: null,
        split_method: "equal",
        reversal_of_id: null,
        created_at: now,
      },
    ],
    shares: [
      { event_id: e, user_id: a, amount_minor: "5001" },
      { event_id: e, user_id: b, amount_minor: "5000" },
    ],
    replacements: [],
  };
}
describe("shared finance backup", () => {
  it("accepts exact cents and empty shared ledgers", () => {
    expect(
      sharedFinanceBackupSchema.parse(archive()).events[0]?.amount_minor,
    ).toBe("10001");
    expect(
      sharedFinanceBackupSchema.safeParse({
        ...archive(),
        events: [],
        shares: [],
      }).success,
    ).toBe(true);
  });
  it("rejects private fields, unknown versions and numeric cents", () => {
    const d = archive();
    for (const value of [
      { ...d, accounts: [] },
      { ...d, schemaVersion: 1 },
      { ...d, events: [{ ...d.events[0], account_id: a }] },
      { ...d, events: [{ ...d.events[0], amount_minor: 10001 }] },
    ])
      expect(sharedFinanceBackupSchema.safeParse(value).success).toBe(false);
  });
  it("returns validation errors for malformed money without throwing", () => {
    const d = archive();
    for (const amount_minor of ["NaN", "1e3", "-1", "", "0", "9".repeat(30)]) {
      expect(() =>
        sharedFinanceBackupSchema.safeParse({
          ...d,
          events: [{ ...d.events[0], amount_minor }],
        }),
      ).not.toThrow();
      expect(
        sharedFinanceBackupSchema.safeParse({
          ...d,
          events: [{ ...d.events[0], amount_minor }],
        }).success,
      ).toBe(false);
    }
  });
  it("rejects missing categories, missing parents, duplicate and incorrect shares", () => {
    const d = archive();
    for (const value of [
      { ...d, events: [{ ...d.events[0], category_id: r }] },
      { ...d, events: [] },
      { ...d, shares: [d.shares[0], d.shares[0]] },
      { ...d, shares: [{ ...d.shares[0], amount_minor: "5000" }, d.shares[1]] },
    ])
      expect(sharedFinanceBackupSchema.safeParse(value).success).toBe(false);
  });
  it("requires exact inverse allocation and only one reversal", () => {
    const d = archive();
    const reversed = {
      ...d,
      events: [...d.events, { ...d.events[0], id: r, reversal_of_id: e }],
      shares: [...d.shares, ...d.shares.map((s) => ({ ...s, event_id: r }))],
    };
    expect(sharedFinanceBackupSchema.safeParse(reversed).success).toBe(true);
    expect(
      sharedFinanceBackupSchema.safeParse({
        ...reversed,
        shares: [
          ...d.shares,
          { event_id: r, user_id: a, amount_minor: "5000" },
          { event_id: r, user_id: b, amount_minor: "5001" },
        ],
      }).success,
    ).toBe(false);
  });
  it("rejects a forged replacement or removed exporter", () => {
    const d = archive();
    expect(
      sharedFinanceBackupSchema.safeParse({
        ...d,
        replacements: [
          {
            original_event_id: e,
            replacement_event_id: e,
            reversal_event_id: r,
            created_by: a,
            created_at: now,
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      sharedFinanceBackupSchema.safeParse({ ...d, memberUserIds: [b] }).success,
    ).toBe(false);
  });
  it("normalizes UUIDs and rejects future shared events", () => {
    const d = archive();
    const withLetters = "a1000000-0000-4000-8000-000000000001";
    expect(
      sharedFinanceBackupSchema.safeParse({
        ...d,
        memberUserIds: [withLetters, withLetters.toUpperCase()],
        exportedBy: withLetters,
      }).success,
    ).toBe(false);
    expect(
      sharedFinanceBackupSchema.safeParse({
        ...d,
        events: [{ ...d.events[0], occurred_on: "2026-12-01" }],
      }).success,
    ).toBe(false);
    expect(
      sharedFinanceBackupSchema.safeParse({ ...d, exportedAt: "invalid" })
        .success,
    ).toBe(false);
  });
});
