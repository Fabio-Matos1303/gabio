import { z } from "zod";

export const visibilitySchema = z.enum(["household", "private"]);
export type Visibility = z.infer<typeof visibilitySchema>;
export const taskKindSchema = z.enum(["task", "event"]);
export type TaskKind = z.infer<typeof taskKindSchema>;
export const taskPrioritySchema = z.enum(["low", "medium", "high"]);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

function validateTaskKind(
  item: {
    kind?: TaskKind | undefined;
    dueAt: string | null;
    eventEndsAt?: string | null | undefined;
  },
  context: z.RefinementCtx,
) {
  if (
    item.kind === "event" &&
    (!item.dueAt ||
      !item.eventEndsAt ||
      Date.parse(item.eventEndsAt) <= Date.parse(item.dueAt))
  )
    context.addIssue({
      code: "custom",
      message: "events require a valid start and end",
      path: ["eventEndsAt"],
    });
  if ((item.kind ?? "task") === "task" && item.eventEndsAt != null)
    context.addIssue({
      code: "custom",
      message: "tasks cannot have an event end",
      path: ["eventEndsAt"],
    });
}

export const taskRecurrenceSchema = z.enum([
  "none",
  "daily",
  "weekly",
  "monthly",
  "custom",
]);
export type TaskRecurrence = z.infer<typeof taskRecurrenceSchema>;

export const taskRecurrenceRuleSchema = z
  .object({
    frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().min(1).max(365),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7),
    until: z.string().date().nullable(),
    timeZone: z.literal("America/Bahia"),
  })
  .strict()
  .superRefine((rule, context) => {
    if (
      new Set(rule.weekdays).size !== rule.weekdays.length ||
      (rule.frequency !== "weekly" && rule.weekdays.length > 0)
    ) {
      context.addIssue({
        code: "custom",
        message: "invalid recurrence weekdays",
        path: ["weekdays"],
      });
    }
  });
export type TaskRecurrenceRule = z.infer<typeof taskRecurrenceRuleSchema>;

function validateTaskRecurrence(
  task: {
    recurrence: TaskRecurrence;
    dueAt: string | null;
    recurrenceRule?: TaskRecurrenceRule | null | undefined;
  },
  context: z.RefinementCtx,
) {
  const rule = task.recurrenceRule;
  if (task.recurrence !== "none" && !task.dueAt) {
    context.addIssue({
      code: "custom",
      message: "recurring tasks require dueAt",
      path: ["dueAt"],
    });
  }
  if ((task.recurrence === "custom") !== Boolean(rule)) {
    context.addIssue({
      code: "custom",
      message: "custom recurrence requires its rule",
      path: ["recurrenceRule"],
    });
  }
  if (rule && task.dueAt) {
    const local = new Date(new Date(task.dueAt).getTime() - 3 * 60 * 60 * 1000);
    if (Number.isNaN(local.getTime())) return;
    if (
      (rule.until && rule.until < local.toISOString().slice(0, 10)) ||
      (rule.weekdays.length > 0 && !rule.weekdays.includes(local.getUTCDay()))
    ) {
      context.addIssue({
        code: "custom",
        message: "first due date must match recurrence days and end date",
        path: ["dueAt"],
      });
    }
  }
}

export const taskStatusSchema = z.enum([
  "open",
  "in_progress",
  "completed",
  "cancelled",
]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const commandSourceSchema = z.enum([
  "pwa",
  "telegram",
  "local-agent",
  "scheduler",
]);

export const taskTagsSchema = z
  .array(
    z
      .string()
      .trim()
      .transform((value) => value.replace(/\s+/g, " "))
      .pipe(z.string().min(1).max(32)),
  )
  .max(10)
  .refine(
    (tags) =>
      new Set(tags.map((tag) => tag.toLocaleLowerCase("pt-BR"))).size ===
      tags.length,
    { message: "duplicate tags" },
  );

const taskPayloadSchema = z
  .object({
    kind: taskKindSchema.optional(),
    eventEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
    title: z.string().trim().min(1).max(240),
    dueAt: z.string().datetime({ offset: true }).nullable().default(null),
    assigneeUserId: z.string().uuid().nullable().default(null),
    visibility: visibilitySchema.default("household"),
    recurrence: taskRecurrenceSchema.default("none"),
    recurrenceRule: taskRecurrenceRuleSchema.nullable().optional(),
    tags: taskTagsSchema.optional(),
  })
  .strict()
  .superRefine(validateTaskRecurrence)
  .superRefine(validateTaskKind);

const taskMutableFieldsSchema = z
  .object({
    kind: taskKindSchema.optional(),
    eventEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
    title: z.string().trim().min(1).max(240),
    dueAt: z.string().datetime({ offset: true }).nullable(),
    assigneeUserId: z.string().uuid().nullable(),
    visibility: visibilitySchema,
    recurrence: taskRecurrenceSchema,
    recurrenceRule: taskRecurrenceRuleSchema.nullable().optional(),
    tags: taskTagsSchema.optional(),
  })
  .strict();

const taskCreatePayloadSchema = taskMutableFieldsSchema.superRefine(
  (payload, context) => {
    validateTaskKind(payload, context);
    validateTaskRecurrence(payload, context);
    if (payload.recurrence !== "none" && payload.dueAt === null)
      context.addIssue({
        code: "custom",
        message: "recurring tasks require dueAt",
        path: ["dueAt"],
      });
  },
);

const taskUpdatePayloadSchema = taskMutableFieldsSchema
  .partial()
  .extend({
    taskId: z.string().uuid(),
    expectedVersion: z.number().int().positive(),
    priority: taskPrioritySchema.optional(),
  })
  .strict()
  .refine(
    ({ taskId: _taskId, expectedVersion: _expectedVersion, ...changes }) =>
      Object.keys(changes).length > 0,
    { message: "at least one task field must be updated" },
  )
  .refine(
    (payload) =>
      payload.priority === undefined || Object.keys(payload).length === 3,
    { message: "priority must be updated independently" },
  );

export const taskCreateCommandSchema = z
  .object({
    commandId: z.string().uuid(),
    type: z.literal("create"),
    payload: taskCreatePayloadSchema,
  })
  .strict();
export const taskUpdateCommandSchema = z
  .object({
    commandId: z.string().uuid(),
    type: z.literal("update"),
    payload: taskUpdatePayloadSchema,
  })
  .strict();
export const taskSetStatusCommandSchema = z
  .object({
    commandId: z.string().uuid(),
    type: z.literal("set_status"),
    payload: z
      .object({
        taskId: z.string().uuid(),
        expectedVersion: z.number().int().positive(),
        status: taskStatusSchema,
      })
      .strict(),
  })
  .strict();
export const taskGatewayCommandSchema = z.discriminatedUnion("type", [
  taskCreateCommandSchema,
  taskUpdateCommandSchema,
  taskSetStatusCommandSchema,
]);
export type TaskGatewayCommand = z.infer<typeof taskGatewayCommandSchema>;

export {
  taskCardContentSchema,
  taskCardCommandSchema,
  taskCardReceiptSchema,
  taskCardSummarySchema,
  taskChecklistSchema,
  checklistItemSchema,
} from "./task-card.js";
export type {
  TaskCardContent,
  TaskChecklist,
  ChecklistItem,
  TaskCardCommand,
  TaskCardReceipt,
} from "./task-card.js";
import { taskCardSummarySchema } from "./task-card.js";

export const taskSchema = z
  .object({
    priority: taskPrioritySchema.optional(),
    kind: taskKindSchema.optional(),
    eventEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
    id: z.string().uuid(),
    householdId: z.string().uuid(),
    cardSummary: taskCardSummarySchema.optional(),
    ownerUserId: z.string().uuid().nullable(),
    createdBy: z.string().uuid(),
    assigneeUserId: z.string().uuid().nullable(),
    title: z.string().trim().min(1).max(240),
    dueAt: z.string().datetime({ offset: true }).nullable(),
    visibility: visibilitySchema,
    recurrence: taskRecurrenceSchema,
    recurrenceRule: taskRecurrenceRuleSchema.nullable().optional(),
    tags: taskTagsSchema.optional(),
    status: taskStatusSchema,
    completedAt: z.string().datetime({ offset: true }).nullable(),
    version: z.number().int().positive(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((task, context) => {
    validateTaskKind(task, context);
    validateTaskRecurrence(task, context);
    if (task.visibility === "private" && task.ownerUserId === null)
      context.addIssue({
        code: "custom",
        message: "private tasks require an owner",
        path: ["ownerUserId"],
      });
    if (
      task.visibility === "private" &&
      task.assigneeUserId !== null &&
      task.assigneeUserId !== task.ownerUserId
    )
      context.addIssue({
        code: "custom",
        message: "private tasks cannot be assigned to another user",
        path: ["assigneeUserId"],
      });
    if (task.recurrence !== "none" && task.dueAt === null)
      context.addIssue({
        code: "custom",
        message: "recurring tasks require dueAt",
        path: ["dueAt"],
      });
    if (task.status === "completed" && task.completedAt === null)
      context.addIssue({
        code: "custom",
        message: "completed tasks require completedAt",
        path: ["completedAt"],
      });
  });
export type Task = z.infer<typeof taskSchema>;
export const taskCommandReceiptSchema = z
  .object({
    commandId: z.string().uuid(),
    replayed: z.boolean(),
    task: taskSchema,
  })
  .strict();
export type TaskCommandReceipt = z.infer<typeof taskCommandReceiptSchema>;
export const taskCommandResponseSchema = taskCommandReceiptSchema;
export type TaskCommandResponse = TaskCommandReceipt;

const transactionPayloadSchema = z
  .object({
    accountId: z.string().uuid(),
    direction: z.enum(["income", "expense"]),
    amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    currencyCode: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .default("BRL"),
    occurredOn: z.string().date(),
    description: z.string().trim().min(1).max(500),
  })
  .strict();

const calendarEventPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    timezone: z.string().default("America/Bahia"),
  })
  .strict()
  .refine((value) => Date.parse(value.startsAt) < Date.parse(value.endsAt), {
    message: "endsAt must be after startsAt",
    path: ["endsAt"],
  });

export const proposedCommandSchema = z.discriminatedUnion("type", [
  z
    .object({ type: z.literal("task.create"), payload: taskPayloadSchema })
    .strict(),
  z
    .object({
      type: z.literal("finance.transaction.create"),
      payload: transactionPayloadSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("calendar.event.create"),
      payload: calendarEventPayloadSchema,
    })
    .strict(),
]);

export type ProposedCommand = z.infer<typeof proposedCommandSchema>;

// The only command parser intended for untrusted clients and model output.
// Identity, household and source are deliberately absent.
export const incomingCommandSchema = proposedCommandSchema;
export type IncomingCommand = z.infer<typeof incomingCommandSchema>;

export const interpretationSchema = z
  .object({
    proposal: proposedCommandSchema.nullable(),
    confidence: z.number().min(0).max(1),
    missingFields: z.array(z.string()).default([]),
    clarificationQuestion: z.string().trim().min(1).nullable().default(null),
  })
  .strict();

export type Interpretation = z.infer<typeof interpretationSchema>;

export const confirmationReceiptSchema = z
  .object({
    confirmationId: z.string().uuid(),
    confirmedBy: z.string().uuid(),
    expiresAt: z.string().datetime({ offset: true }),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

// Internal-only: the gateway derives identity and scope from the authenticated session.
export const authenticatedCommandEnvelopeSchema = z
  .object({
    commandId: z.string().uuid(),
    actorUserId: z.string().uuid(),
    householdId: z.string().uuid(),
    source: commandSourceSchema,
    occurredAt: z.string().datetime({ offset: true }),
    command: proposedCommandSchema,
    confirmation: confirmationReceiptSchema.nullable().default(null),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.command.type === "finance.transaction.create" &&
      value.confirmation === null
    ) {
      context.addIssue({
        code: "custom",
        message: "financial commands require confirmation",
        path: ["confirmation"],
      });
    }
  });

export type AuthenticatedCommandEnvelope = z.infer<
  typeof authenticatedCommandEnvelopeSchema
>;

export const financeDirectionSchema = z.enum(["income", "expense"]);
export const financeAccountTypeSchema = z.enum([
  "cash",
  "checking",
  "savings",
  "credit_card",
  "other",
]);
export const financeCategoryKindSchema = z.enum(["income", "expense", "both"]);
export const financeRecurrenceFrequencySchema = z.enum([
  "weekly",
  "monthly",
  "yearly",
]);
const brlMinorSchema = z.number().int().positive().safe();
const financeTextSchema = z.string().trim().min(1).max(500);
const financeVisibilitySchema = visibilitySchema;
const financeVersionSchema = z.number().int().positive();

export const financeGatewayCommandSchema = z.discriminatedUnion("type", [
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("create_account"),
      payload: z
        .object({
          name: financeTextSchema.max(120),
          accountType: financeAccountTypeSchema,
          currencyCode: z.literal("BRL"),
          visibility: financeVisibilitySchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("update_account"),
      payload: z
        .object({
          accountId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
          name: financeTextSchema.max(120),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("archive_account"),
      payload: z
        .object({
          accountId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("create_category"),
      payload: z
        .object({
          name: financeTextSchema.max(120),
          kind: financeCategoryKindSchema,
          visibility: financeVisibilitySchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("update_category"),
      payload: z
        .object({
          categoryId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
          name: financeTextSchema.max(120),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("archive_category"),
      payload: z
        .object({
          categoryId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("create_transaction"),
      payload: z
        .object({
          accountId: z.string().uuid(),
          categoryId: z.string().uuid().nullable(),
          direction: financeDirectionSchema,
          amountMinor: brlMinorSchema,
          currencyCode: z.literal("BRL"),
          description: financeTextSchema,
          occurredOn: z.string().date(),
          visibility: financeVisibilitySchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("reverse_transaction"),
      payload: z
        .object({ transactionId: z.string().uuid(), reason: financeTextSchema })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("set_budget"),
      payload: z
        .object({
          categoryId: z.string().uuid(),
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
          amountMinor: brlMinorSchema,
          currencyCode: z.literal("BRL"),
          visibility: financeVisibilitySchema,
          expectedVersion: financeVersionSchema.optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("create_recurrence"),
      payload: z
        .object({
          accountId: z.string().uuid(),
          categoryId: z.string().uuid().nullable(),
          direction: financeDirectionSchema,
          amountMinor: brlMinorSchema,
          currencyCode: z.literal("BRL"),
          description: financeTextSchema,
          frequency: financeRecurrenceFrequencySchema,
          nextDueOn: z.string().date(),
          visibility: financeVisibilitySchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("update_recurrence"),
      payload: z
        .object({
          recurrenceId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
          nextDueOn: z.string().date().optional(),
          amountMinor: brlMinorSchema.optional(),
        })
        .strict()
        .refine(
          (value) =>
            value.nextDueOn !== undefined || value.amountMinor !== undefined,
          "at least one change is required",
        ),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("archive_recurrence"),
      payload: z
        .object({
          recurrenceId: z.string().uuid(),
          expectedVersion: financeVersionSchema,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      commandId: z.string().uuid(),
      type: z.literal("create_installment_plan"),
      payload: z
        .object({
          accountId: z.string().uuid(),
          categoryId: z.string().uuid().nullable(),
          description: financeTextSchema,
          totalAmountMinor: brlMinorSchema,
          installmentCount: z.number().int().min(2).max(360),
          currencyCode: z.literal("BRL"),
          firstDueOn: z.string().date(),
          visibility: financeVisibilitySchema,
        })
        .strict(),
    })
    .strict(),
]);
export type FinanceGatewayCommand = z.infer<typeof financeGatewayCommandSchema>;

export const financeCommandReviewSchema = z
  .object({
    operation: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(500).optional(),
    accountName: z.string().trim().min(1).max(120).optional(),
    categoryName: z.string().trim().min(1).max(120).optional(),
    direction: z.enum(["income", "expense"]).optional(),
    amountMinor: z.string().regex(/^\d+$/).optional(),
    date: z.string().date().optional(),
    visibility: financeVisibilitySchema.optional(),
    installmentCount: z.string().regex(/^\d+$/).optional(),
    targetId: z.string().uuid().optional(),
    targetType: z
      .enum(["account", "category", "recurrence", "transaction"])
      .optional(),
    targetName: z.string().trim().min(1).max(500).optional(),
    originalAccountName: z.string().trim().min(1).max(120).optional(),
    originalDirection: z.enum(["income", "expense"]).optional(),
    originalAmountMinor: z.string().regex(/^\d+$/).optional(),
    originalDate: z.string().date().optional(),
  })
  .strict();

export const financeCommandProposalSchema = z
  .object({
    proposalId: z.string().uuid(),
    commandId: z.string().uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    summary: z.string().trim().min(1).max(1000),
    review: financeCommandReviewSchema,
    expiresAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type FinanceCommandProposal = z.infer<
  typeof financeCommandProposalSchema
>;
export const financeCommandConfirmationSchema = z
  .object({
    commandId: z.string().uuid(),
    proposalId: z.string().uuid(),
    confirmationHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type FinanceCommandConfirmation = z.infer<
  typeof financeCommandConfirmationSchema
>;
export const financeCommandReceiptSchema = z
  .object({
    commandId: z.string().uuid(),
    commandHash: z.string().regex(/^[a-f0-9]{64}$/),
    replayed: z.boolean(),
    affectedIds: z.array(z.string().uuid()).min(1).max(360),
  })
  .strict();
export type FinanceCommandReceipt = z.infer<typeof financeCommandReceiptSchema>;

const financeEntityBaseSchema = z
  .object({
    id: z.string().uuid(),
    householdId: z.string().uuid(),
    ownerUserId: z.string().uuid().nullable(),
    createdBy: z.string().uuid(),
    visibility: visibilitySchema,
    version: z.number().int().positive(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const financeAccountSchema = financeEntityBaseSchema
  .extend({
    name: financeTextSchema.max(120),
    accountType: financeAccountTypeSchema,
    currencyCode: z.literal("BRL"),
    archivedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export const financeCategorySchema = financeEntityBaseSchema
  .extend({
    name: financeTextSchema.max(120),
    kind: financeCategoryKindSchema,
    archivedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export const financeTransactionSchema = financeEntityBaseSchema
  .extend({
    accountId: z.string().uuid(),
    categoryId: z.string().uuid().nullable(),
    direction: financeDirectionSchema,
    amountMinor: brlMinorSchema,
    currencyCode: z.literal("BRL"),
    description: financeTextSchema,
    occurredOn: z.string().date(),
    reversedTransactionId: z.string().uuid().nullable(),
    installmentPlanId: z.string().uuid().nullable(),
    installmentNumber: z.number().int().positive().nullable(),
    recurrenceId: z.string().uuid().nullable(),
  })
  .strict();
export const financeBudgetSchema = financeEntityBaseSchema
  .extend({
    categoryId: z.string().uuid(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
    amountMinor: brlMinorSchema,
    currencyCode: z.literal("BRL"),
  })
  .strict();
export const financeRecurrenceSchema = financeEntityBaseSchema
  .extend({
    accountId: z.string().uuid(),
    categoryId: z.string().uuid().nullable(),
    direction: financeDirectionSchema,
    amountMinor: brlMinorSchema,
    currencyCode: z.literal("BRL"),
    description: financeTextSchema,
    frequency: financeRecurrenceFrequencySchema,
    nextDueOn: z.string().date(),
    archivedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export const financeInstallmentPlanSchema = financeEntityBaseSchema
  .extend({
    accountId: z.string().uuid(),
    categoryId: z.string().uuid().nullable(),
    description: financeTextSchema,
    totalAmountMinor: brlMinorSchema,
    installmentCount: z.number().int().min(2).max(360),
    currencyCode: z.literal("BRL"),
    firstDueOn: z.string().date(),
  })
  .strict();
export type FinanceAccount = z.infer<typeof financeAccountSchema>;
export type FinanceCategory = z.infer<typeof financeCategorySchema>;
export type FinanceTransaction = z.infer<typeof financeTransactionSchema>;
export type FinanceBudget = z.infer<typeof financeBudgetSchema>;
export type FinanceRecurrence = z.infer<typeof financeRecurrenceSchema>;
export type FinanceInstallmentPlan = z.infer<
  typeof financeInstallmentPlanSchema
>;

export * from "./finance-sharing.js";
export * from "./finance-personal.js";
export * from "./finance-amendments.js";
export * from "./finance-backup.js";
export * from "./finance-household.js";
export * from "./finance-planning.js";
