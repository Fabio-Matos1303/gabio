import { z } from "zod";
import {
  sharedExpenseInputSchema,
  sharingMinorSchema,
  sharingShareSchema,
  sharingSignedMinorSchema,
  sharingQuerySchema,
} from "./finance-sharing.js";
const id = z.string().uuid();
const reason = z.string().trim().min(1).max(500);
const envelope = { schemaVersion: z.literal(3), commandId: id };
export const financeAmendmentCommandSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...envelope,
      type: z.literal("replace_shared_expense"),
      payload: z
        .object({
          eventId: id,
          reason,
          expense: sharedExpenseInputSchema,
          paymentAccountId: id.nullable(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...envelope,
      type: z.literal("link_own_cash_payment"),
      payload: z.object({ eventId: id, accountId: id }).strict(),
    })
    .strict(),
  z
    .object({
      ...envelope,
      type: z.literal("reconcile_own_cash_payment"),
      payload: z.object({ cashEntryId: id, reason }).strict(),
    })
    .strict(),
]);
export type FinanceAmendmentCommand = z.infer<
  typeof financeAmendmentCommandSchema
>;
export const financeCashLinkSchema = z
  .object({
    schemaVersion: z.literal(3),
    eventId: id,
    status: z.enum([
      "unlinked",
      "linked",
      "reconcile",
      "reconciled",
      "not_applicable",
    ]),
    cashEntryId: id.nullable(),
    accountId: id.nullable(),
    accountName: z.string().max(120).nullable(),
    accounts: z
      .array(z.object({ id, name: z.string().max(120) }).strict())
      .max(500),
  })
  .strict();
export type FinanceCashLink = z.infer<typeof financeCashLinkSchema>;
export const financeAmendmentProposalSchema = z
  .object({
    schemaVersion: z.literal(3),
    proposalId: id,
    commandId: id,
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime({ offset: true }),
    review: z
      .object({
        operation: z.enum([
          "replace_shared_expense",
          "link_own_cash_payment",
          "reconcile_own_cash_payment",
        ]),
        description: z.string().max(500),
        reason: z.string().max(500).nullable(),
        amountMinor: sharingMinorSchema,
        originalAmountMinor: sharingMinorSchema.nullable(),
        occurredOn: z.string().date(),
        accountName: z.string().max(120).nullable(),
        originalAccountName: z.string().max(120).nullable(),
        categoryName: z.string().max(120).nullable(),
        direction: z.enum(["income", "expense"]).nullable(),
        shares: z.array(sharingShareSchema).max(2),
        creditBeforeMinor: sharingSignedMinorSchema,
        creditAfterMinor: sharingSignedMinorSchema,
      })
      .strict(),
  })
  .strict();
export type FinanceAmendmentProposal = z.infer<
  typeof financeAmendmentProposalSchema
>;
export const financeAmendmentReceiptSchema = z
  .object({
    schemaVersion: z.literal(3),
    commandId: id,
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    replayed: z.boolean(),
    resultId: id,
  })
  .strict();
export type FinanceAmendmentReceipt = z.infer<
  typeof financeAmendmentReceiptSchema
>;
export const financeCashQuerySchema = sharingQuerySchema;
export type FinanceCashQuery = z.infer<typeof financeCashQuerySchema>;
export const financeCashEntrySchema = z
  .object({
    id,
    source: z.enum(["personal", "payment"]),
    accountName: z.string().max(120),
    direction: z.enum(["income", "expense"]),
    amountMinor: z.string().regex(/^[1-9]\d{0,18}$/),
    occurredOn: z.string().date(),
    description: z.string().max(500),
    originEventId: id.nullable(),
    reversalOfId: id.nullable(),
    canReconcile: z.boolean(),
  })
  .strict();
export type FinanceCashEntry = z.infer<typeof financeCashEntrySchema>;
export const financeCashOverviewSchema = z
  .object({
    schemaVersion: z.literal(3),
    actorUserId: id,
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    snapshotToken: z.string().regex(/^[a-f0-9]{64}$/),
    incomeMinor: sharingSignedMinorSchema,
    expenseMinor: sharingSignedMinorSchema,
    netMinor: sharingSignedMinorSchema,
    entries: z.array(financeCashEntrySchema).max(30),
    hasMore: z.boolean(),
  })
  .strict();
export type FinanceCashOverview = z.infer<typeof financeCashOverviewSchema>;
