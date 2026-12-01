import { z } from "zod";

export const sharingMinorSchema = z.string().regex(/^[1-9]\d{0,10}$/);
export const sharingSignedMinorSchema = z.string().regex(/^-?(0|[1-9]\d*)$/);
const nonNegativeMinor = z.string().regex(/^(0|[1-9]\d{0,10})$/);
const memberId = z.string().uuid();
const splitMembers = z
  .array(
    z
      .object({
        userId: memberId,
        value: nonNegativeMinor,
      })
      .strict(),
  )
  .length(2)
  .refine(
    (members) => new Set(members.map((m) => m.userId)).size === members.length,
  );

export const sharedExpenseInputSchema = z
  .object({
    description: z.string().trim().min(1).max(500),
    amountMinor: sharingMinorSchema,
    currencyCode: z.literal("BRL"),
    occurredOn: z.string().date(),
    categoryId: z.string().uuid().nullable(),
    splitMethod: z.enum(["equal", "percentage", "fixed"]),
    members: splitMembers,
  })
  .strict()
  .superRefine((input, ctx) => {
    if (
      !/^[1-9]\d{0,10}$/.test(input.amountMinor) ||
      input.members.some((m) => !/^(0|[1-9]\d{0,10})$/.test(m.value))
    )
      return;
    const sum = input.members.reduce(
      (total, member) => total + BigInt(member.value),
      0n,
    );
    const expected =
      input.splitMethod === "equal"
        ? 2n
        : input.splitMethod === "percentage"
          ? 10000n
          : BigInt(input.amountMinor);
    if (
      sum !== expected ||
      (input.splitMethod === "equal" &&
        input.members.some((m) => m.value !== "1"))
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid split total",
        path: ["members"],
      });
    }
  });

const envelope = { schemaVersion: z.literal(2), commandId: z.string().uuid() };
const reversePayload = z
  .object({
    eventId: z.string().uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export const sharingCommandSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...envelope,
      type: z.literal("create_shared_expense"),
      payload: sharedExpenseInputSchema,
    })
    .strict(),
  z
    .object({
      ...envelope,
      type: z.literal("create_settlement"),
      payload: z
        .object({
          toUserId: memberId,
          amountMinor: sharingMinorSchema,
          currencyCode: z.literal("BRL"),
          occurredOn: z.string().date(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...envelope,
      type: z.literal("reverse_shared_event"),
      payload: reversePayload,
    })
    .strict(),
]);
export type SharingCommand = z.infer<typeof sharingCommandSchema>;
export type SharedExpenseInput = z.infer<typeof sharedExpenseInputSchema>;

export const sharingShareSchema = z
  .object({ userId: memberId, amountMinor: nonNegativeMinor })
  .strict();
export const sharingEventSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["expense", "settlement"]),
    createdBy: memberId,
    payerUserId: memberId,
    toUserId: memberId.nullable(),
    description: z.string().max(500),
    amountMinor: sharingMinorSchema,
    occurredOn: z.string().date(),
    categoryId: z.string().uuid().nullable(),
    categoryName: z.string().max(120).nullable(),
    reversalOfId: z.string().uuid().nullable(),
    reversed: z.boolean(),
    shares: z.array(sharingShareSchema).max(2),
  })
  .strict();
export type SharingEvent = z.infer<typeof sharingEventSchema>;
export const sharingQuerySchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    offset: z.number().int().min(0).max(100000).default(0),
  })
  .strict();
export type SharingQuery = z.infer<typeof sharingQuerySchema>;
export const sharingOverviewSchema = z
  .object({
    schemaVersion: z.literal(2),
    actorUserId: memberId,
    revision: z.number().int().nonnegative().safe(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    expenseMinor: sharingSignedMinorSchema,
    ownShareMinor: sharingSignedMinorSchema,
    creditMinor: sharingSignedMinorSchema,
    entries: z.array(sharingEventSchema).max(30),
    hasMore: z.boolean(),
    categories: z
      .array(
        z.object({ id: z.string().uuid(), name: z.string().max(120) }).strict(),
      )
      .max(500),
    members: z
      .array(
        z
          .object({ userId: memberId, displayName: z.string().max(120) })
          .strict(),
      )
      .max(2),
  })
  .strict();
export type SharingOverview = z.infer<typeof sharingOverviewSchema>;

export const sharingProposalSchema = z
  .object({
    schemaVersion: z.literal(2),
    proposalId: z.string().uuid(),
    commandId: z.string().uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime({ offset: true }),
    review: z
      .object({
        operation: z.enum([
          "create_shared_expense",
          "create_settlement",
          "reverse_shared_event",
        ]),
        description: z.string().max(500),
        amountMinor: sharingMinorSchema,
        occurredOn: z.string().date(),
        shares: z.array(sharingShareSchema).max(2),
        creditBeforeMinor: sharingSignedMinorSchema,
        creditAfterMinor: sharingSignedMinorSchema,
        categoryName: z.string().max(120).nullable(),
        toUserId: memberId.nullable(),
      })
      .strict(),
  })
  .strict();
export type SharingProposal = z.infer<typeof sharingProposalSchema>;
export const sharingConfirmationSchema = z
  .object({
    commandId: z.string().uuid(),
    proposalId: z.string().uuid(),
    confirmationHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type SharingConfirmation = z.infer<typeof sharingConfirmationSchema>;
export const sharingReceiptSchema = z
  .object({
    schemaVersion: z.literal(2),
    commandId: z.string().uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    replayed: z.boolean(),
    eventId: z.string().uuid(),
    revision: z.number().int().positive().safe(),
  })
  .strict();
export type SharingReceipt = z.infer<typeof sharingReceiptSchema>;
