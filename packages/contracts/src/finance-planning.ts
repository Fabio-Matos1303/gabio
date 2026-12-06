import { z } from "zod";
import {
  sharingCommandSchema,
  sharingProposalSchema,
} from "./finance-sharing.js";

const money = z.string().regex(/^[1-9][0-9]{0,10}$/);
const signed = z.string().regex(/^-?[0-9]+$/);
const version = z.number().int().min(0).max(2147483645);
const month = z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/);
const sharingExpense = sharingCommandSchema.options[0].shape.payload;
export const planningQuerySchema = z.object({ month }).strict();
export const planningCommandSchema = z.discriminatedUnion("type", [
  z
    .object({
      schemaVersion: z.literal(1),
      commandId: z.uuid(),
      type: z.literal("create_plan"),
      payload: z
        .object({
          description: z.string().trim().min(1).max(500),
          amountMinor: money,
          dueOn: z.string().date(),
          cadence: z.enum(["once", "monthly", "installments"]),
          count: z.number().int().min(1).max(120),
          categoryId: z.uuid().nullable(),
        })
        .strict()
        .refine(
          (p) =>
            p.cadence === "installments"
              ? p.count >= 2 &&
                /^[1-9][0-9]{0,10}$/.test(p.amountMinor) &&
                BigInt(p.amountMinor) >= BigInt(p.count)
              : p.count === 1,
          "invalid installment count",
        ),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal(1),
      commandId: z.uuid(),
      type: z.literal("archive_plan"),
      payload: z
        .object({ planId: z.uuid(), expectedVersion: version })
        .strict(),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal(1),
      commandId: z.uuid(),
      type: z.literal("pay_plan"),
      payload: z
        .object({
          planId: z.uuid(),
          expectedVersion: version,
          dueOn: z.string().date(),
          occurredOn: z.string().date(),
          amountMinor: money,
          splitMethod: sharingExpense.shape.splitMethod,
          members: sharingExpense.shape.members,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal(1),
      commandId: z.uuid(),
      type: z.literal("set_household_budget"),
      payload: z
        .object({ month, amountMinor: money, expectedVersion: version })
        .strict(),
    })
    .strict(),
]);
export const planningOverviewSchema = z
  .object({
    schemaVersion: z.literal(1),
    month,
    budgetMinor: money.nullable(),
    budgetVersion: version,
    realizedMinor: signed,
    plannedMinor: z.string().regex(/^[0-9]+$/),
    members: z
      .array(z.object({ userId: z.uuid(), displayName: z.string() }).strict())
      .max(2),
    categories: z
      .array(z.object({ id: z.uuid(), name: z.string() }).strict())
      .max(1000),
    items: z
      .array(
        z
          .object({
            planId: z.uuid(),
            version,
            description: z.string(),
            amountMinor: money,
            dueOn: z.string().date(),
            cadence: z.enum(["once", "monthly", "installments"]),
            installment: z.number().int().min(1).max(120).nullable(),
            count: z.number().int().min(1).max(120),
            categoryId: z.uuid().nullable(),
            eventId: z.uuid().nullable(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export const planningProposalSchema = z
  .object({
    schemaVersion: z.literal(1),
    proposalId: z.uuid(),
    commandId: z.uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime({ offset: true }),
    review: z
      .object({
        operation: z.enum([
          "create_plan",
          "archive_plan",
          "pay_plan",
          "set_household_budget",
        ]),
        description: z.string(),
        amountMinor: z.string().regex(/^[0-9]+$/),
        dueOn: z.string().date().nullable(),
        expectedVersion: version,
        cadence: z.enum(["once", "monthly", "installments"]).nullable(),
        count: z.number().int().min(1).max(120).nullable(),
        categoryName: z.string().nullable(),
        sharing: sharingProposalSchema.shape.review.nullable(),
      })
      .strict(),
  })
  .strict();
export const planningReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    commandId: z.uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    replayed: z.boolean(),
    resourceId: z.uuid().nullable(),
  })
  .strict();
export type PlanningCommand = z.infer<typeof planningCommandSchema>;
export type PlanningOverview = z.infer<typeof planningOverviewSchema>;
export type PlanningProposal = z.infer<typeof planningProposalSchema>;
export type PlanningItem = PlanningOverview["items"][number];
