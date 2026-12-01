import { z } from "zod";

const id = z
  .string()
  .uuid()
  .transform((s) => s.toLowerCase());
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => !s.includes("\0") && s.trim().length > 0);
const minor = z.string().regex(/^[1-9]\d{0,10}$/);
const shareMinor = z.string().regex(/^(0|[1-9]\d{0,10})$/);
const instant = z.string().datetime({ offset: true });
const category = z
  .object({
    id,
    created_by: id,
    name: text(120),
    kind: z.enum(["income", "expense", "both"]),
    is_archived: z.boolean(),
    archived_at: instant.nullable(),
    version: z.number().int().positive().max(2147483647),
    created_at: instant,
    updated_at: instant,
  })
  .strict();
const event = z
  .object({
    id,
    created_by: id,
    payer_user_id: id,
    to_user_id: id.nullable(),
    kind: z.enum(["expense", "settlement"]),
    description: text(500),
    amount_minor: minor,
    currency_code: z.literal("BRL"),
    occurred_on: z.string().date(),
    category_id: id.nullable(),
    split_method: z.enum(["equal", "percentage", "fixed"]).nullable(),
    reversal_of_id: id.nullable(),
    created_at: instant,
  })
  .strict();

// A shared archive never accepts account, private cash, proposal or session fields.
export const sharedFinanceBackupSchema = z
  .object({
    format: z.literal("gabio.finance.shared"),
    schemaVersion: z.literal(2),
    currencyUnit: z.literal("minor"),
    householdId: id,
    exportedBy: id,
    exportedAt: instant,
    memberUserIds: z.array(id).min(1).max(2),
    categories: z.array(category).max(1000),
    events: z.array(event).max(10000),
    shares: z
      .array(
        z
          .object({ event_id: id, user_id: id, amount_minor: shareMinor })
          .strict(),
      )
      .max(20000),
    replacements: z
      .array(
        z
          .object({
            original_event_id: id,
            replacement_event_id: id,
            reversal_event_id: id,
            created_by: id,
            created_at: instant,
          })
          .strict(),
      )
      .max(5000),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const unique = (items: string[]) => new Set(items).size === items.length;
    // Refinements can run after regex failures; convert only validated integers.
    if (
      doc.events.some((e) => !minor.safeParse(e.amount_minor).success) ||
      doc.shares.some((s) => !shareMinor.safeParse(s.amount_minor).success)
    )
      return;
    if (
      !unique(doc.memberUserIds) ||
      !doc.memberUserIds.includes(doc.exportedBy)
    )
      fail("Invalid current membership");
    if (
      !unique(doc.categories.map((c) => c.id)) ||
      !unique(doc.events.map((e) => e.id)) ||
      !unique(doc.shares.map((s) => `${s.event_id}:${s.user_id}`))
    )
      fail("Duplicate archive record");
    if (instant.safeParse(doc.exportedAt).success) {
      const exportedDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Bahia",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(doc.exportedAt));
      if (doc.events.some((e) => e.occurred_on > exportedDay))
        fail("Future event in shared archive");
    }
    const categories = new Map(doc.categories.map((c) => [c.id, c]));
    const events = new Map(doc.events.map((e) => [e.id, e]));
    const shares = new Map<string, typeof doc.shares>();
    for (const s of doc.shares) {
      if (events.get(s.event_id)?.kind !== "expense")
        fail("Share without expense");
      const group = shares.get(s.event_id) ?? [];
      group.push(s);
      shares.set(s.event_id, group);
    }
    const reversed = new Set<string>();
    for (const e of doc.events) {
      const own = shares.get(e.id) ?? [];
      if (e.created_by !== e.payer_user_id || !e.description.trim())
        fail("Invalid event author or description");
      if (e.kind === "expense") {
        if (
          e.to_user_id !== null ||
          e.split_method === null ||
          own.length !== 2 ||
          !own.some((s) => s.user_id === e.payer_user_id) ||
          own.reduce((n, s) => n + BigInt(s.amount_minor), 0n) !==
            BigInt(e.amount_minor)
        )
          fail("Invalid expense allocation");
        if (
          e.category_id !== null &&
          (!categories.has(e.category_id) ||
            categories.get(e.category_id)?.kind === "income")
        )
          fail("Missing expense category");
      } else if (
        e.to_user_id === null ||
        e.to_user_id === e.payer_user_id ||
        e.category_id !== null ||
        e.split_method !== null ||
        own.length
      )
        fail("Invalid settlement");
      if (e.reversal_of_id !== null) {
        const original = events.get(e.reversal_of_id);
        if (
          !original ||
          original.reversal_of_id !== null ||
          reversed.has(e.reversal_of_id) ||
          original.kind !== e.kind ||
          original.payer_user_id !== e.payer_user_id ||
          original.to_user_id !== e.to_user_id ||
          original.amount_minor !== e.amount_minor ||
          original.category_id !== e.category_id ||
          original.split_method !== e.split_method ||
          e.occurred_on < original.occurred_on
        )
          fail("Invalid event reversal");
        const originalShares = shares.get(e.reversal_of_id) ?? [];
        if (
          own.length !== originalShares.length ||
          own.some(
            (s) =>
              !originalShares.some(
                (o) =>
                  o.user_id === s.user_id && o.amount_minor === s.amount_minor,
              ),
          )
        )
          fail("Invalid reversal allocation");
        reversed.add(e.reversal_of_id);
      }
    }
    for (const key of [
      "original_event_id",
      "replacement_event_id",
      "reversal_event_id",
    ] as const)
      if (!unique(doc.replacements.map((r) => r[key])))
        fail("Duplicate replacement relationship");
    for (const r of doc.replacements) {
      const original = events.get(r.original_event_id),
        replacement = events.get(r.replacement_event_id),
        reversal = events.get(r.reversal_event_id);
      if (
        !original ||
        !replacement ||
        !reversal ||
        original.kind !== "expense" ||
        replacement.kind !== "expense" ||
        original.reversal_of_id !== null ||
        replacement.reversal_of_id !== null ||
        reversal.reversal_of_id !== original.id ||
        replacement.id === original.id ||
        [original, replacement, reversal].some(
          (e) => e.created_by !== r.created_by,
        )
      )
        fail("Invalid replacement relationship");
    }
    const next = new Map(
      doc.replacements.map((r) => [
        r.original_event_id,
        r.replacement_event_id,
      ]),
    );
    const done = new Set<string>();
    for (const start of next.keys()) {
      const path = new Set<string>();
      let current: string | undefined = start;
      while (current && !done.has(current)) {
        if (path.has(current)) {
          fail("Cyclic replacement relationship");
          break;
        }
        path.add(current);
        current = next.get(current);
      }
      for (const id of path) done.add(id);
    }
  });

export type SharedFinanceBackup = z.infer<typeof sharedFinanceBackupSchema>;
