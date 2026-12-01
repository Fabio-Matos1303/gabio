import { z } from "zod";
import { sharingSignedMinorSchema } from "./finance-sharing.js";

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const minor = z.string().regex(/^(0|[1-9]\d{0,18})$/);
export const personalFinanceQuerySchema = z
  .object({
    month,
    offset: z.number().int().min(0).max(100000).default(0),
    kind: z.enum(["all", "income", "expense"]).default("all"),
    search: z.string().trim().max(120).default(""),
  })
  .strict();
export type PersonalFinanceQuery = z.infer<typeof personalFinanceQuerySchema>;
export const personalFinanceEntrySchema = z
  .object({
    id: z.string().uuid(),
    source: z.enum(["personal", "shared"]),
    description: z.string().max(500),
    kind: z.enum(["income", "expense"]),
    amountMinor: minor,
    effectMinor: sharingSignedMinorSchema,
    occurredOn: z.string().date(),
    recordedOn: z.string().date(),
    categoryName: z.string().max(120).nullable(),
    accountId: z.string().uuid().nullable(),
    accountName: z.string().max(120).nullable(),
    reversalOfId: z.string().uuid().nullable(),
    reversed: z.boolean(),
  })
  .strict();
export type PersonalFinanceEntry = z.infer<typeof personalFinanceEntrySchema>;
export const personalFinanceOverviewSchema = z
  .object({
    schemaVersion: z.literal(2),
    actorUserId: z.string().uuid(),
    month,
    snapshotToken: z.string().regex(/^[a-f0-9]{64}$/),
    incomeMinor: sharingSignedMinorSchema,
    privateExpenseMinor: sharingSignedMinorSchema,
    sharedExpenseMinor: sharingSignedMinorSchema,
    expenseMinor: sharingSignedMinorSchema,
    resultMinor: sharingSignedMinorSchema,
    creditMinor: sharingSignedMinorSchema,
    entries: z.array(personalFinanceEntrySchema).max(30),
    hasMore: z.boolean(),
    accounts: z
      .array(
        z.object({ id: z.string().uuid(), name: z.string().max(120) }).strict(),
      )
      .max(500),
    categories: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            name: z.string().max(120),
            kind: z.enum(["income", "expense", "both"]),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export type PersonalFinanceOverview = z.infer<
  typeof personalFinanceOverviewSchema
>;
