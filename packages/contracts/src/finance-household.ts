import { z } from "zod";
import {
  sharingOverviewSchema,
  sharingConfirmationSchema,
} from "./finance-sharing.js";

const uuid = z.string().uuid();
const token = z.string().regex(/^[a-f0-9]{64}$/);
export const householdCursorSchema = z
  .object({ date: z.string().date(), id: uuid, token })
  .strict();
export const householdFinanceQuerySchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    kind: z.enum(["all", "expense", "settlement"]),
    categoryId: uuid.nullable(),
    payerUserId: uuid.nullable(),
    status: z.enum(["all", "active", "reversed"]),
    search: z.string().trim().max(120),
    cursor: householdCursorSchema.nullable(),
  })
  .strict();
export const householdFinanceOverviewSchema = sharingOverviewSchema
  .extend({
    snapshotToken: token,
    nextCursor: householdCursorSchema.nullable(),
    filterCategories: z
      .array(z.object({ id: uuid, name: z.string().max(120) }).strict())
      .max(1000),
  })
  .strict();
export type HouseholdFinanceQuery = z.infer<typeof householdFinanceQuerySchema>;
export type HouseholdFinanceOverview = z.infer<
  typeof householdFinanceOverviewSchema
>;
export type HouseholdCursor = z.infer<typeof householdCursorSchema>;

const basisPoints = z.number().int().min(0).max(10000);
export const splitPreferenceSchema = z
  .object({
    schemaVersion: z.literal(1),
    actorUserId: uuid,
    otherUserId: uuid.nullable(),
    version: z.number().int().min(0).max(2147483646),
    splitMethod: z.enum(["equal", "percentage"]),
    ownBasisPoints: basisPoints,
    applicable: z.boolean(),
  })
  .strict();
export const splitPreferenceCommandSchema = z
  .object({
    schemaVersion: z.literal(1),
    commandId: uuid,
    type: z.literal("set_own_split_preference"),
    payload: z
      .object({
        expectedVersion: z.number().int().min(0).max(2147483645),
        otherUserId: uuid,
        splitMethod: z.enum(["equal", "percentage"]),
        ownBasisPoints: basisPoints,
      })
      .strict(),
  })
  .strict()
  .refine(
    (c) =>
      c.payload.splitMethod !== "equal" || c.payload.ownBasisPoints === 5000,
  );
export const splitPreferenceProposalSchema = z
  .object({
    schemaVersion: z.literal(1),
    proposalId: uuid,
    commandId: uuid,
    commandHash: token,
    expiresAt: z.string().datetime({ offset: true }),
    review: z
      .object({
        otherUserId: uuid,
        otherDisplayName: z.string().max(120),
        splitMethod: z.enum(["equal", "percentage"]),
        ownBasisPoints: basisPoints,
        otherBasisPoints: basisPoints,
        expectedVersion: z.number().int().min(0).max(2147483645),
      })
      .strict(),
  })
  .strict();
export const splitPreferenceReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    commandId: uuid,
    commandHash: token,
    replayed: z.boolean(),
    version: z.number().int().positive().max(2147483646),
  })
  .strict();
export { sharingConfirmationSchema as splitPreferenceConfirmationSchema };
export type SplitPreference = z.infer<typeof splitPreferenceSchema>;
export type SplitPreferenceCommand = z.infer<
  typeof splitPreferenceCommandSchema
>;
export type SplitPreferenceProposal = z.infer<
  typeof splitPreferenceProposalSchema
>;
export type SplitPreferenceReceipt = z.infer<
  typeof splitPreferenceReceiptSchema
>;
