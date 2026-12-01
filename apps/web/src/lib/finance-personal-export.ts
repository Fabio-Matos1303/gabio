import { z } from "zod";
import {
  personalFinanceEntrySchema,
  personalFinanceOverviewSchema,
  personalFinanceQuerySchema,
  sharingSignedMinorSchema,
  type PersonalFinanceOverview,
  type PersonalFinanceQuery,
} from "@gabio/contracts";
export class PersonalFinanceReportError extends Error {}

export const personalFinanceReportSchema = z
  .object({
    schemaVersion: z.literal(2),
    reportType: z.literal("personal_month"),
    exportedAt: z.string().datetime({ offset: true }),
    actorUserId: z.string().uuid(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    summary: z
      .object({
        incomeMinor: sharingSignedMinorSchema,
        privateExpenseMinor: sharingSignedMinorSchema,
        sharedExpenseMinor: sharingSignedMinorSchema,
        expenseMinor: sharingSignedMinorSchema,
        resultMinor: sharingSignedMinorSchema,
      })
      .strict(),
    entries: z.array(personalFinanceEntrySchema).max(10000),
  })
  .strict();

/** A report is not a restorable ledger backup. Abort rather than export mixed snapshots. */
export async function exportPersonalFinanceMonth(
  month: string,
  read: (query: PersonalFinanceQuery) => Promise<PersonalFinanceOverview>,
) {
  const query = personalFinanceQuerySchema.parse({
    month,
    offset: 0,
    kind: "all",
    search: "",
  });
  let first: PersonalFinanceOverview | null = null;
  const entries: z.infer<typeof personalFinanceEntrySchema>[] = [];
  const identifiers = new Set<string>();
  for (;;) {
    const page = personalFinanceOverviewSchema.parse(
      await read({ ...query, offset: entries.length }),
    );
    if (
      page.month !== month ||
      (first &&
        (page.actorUserId !== first.actorUserId ||
          page.snapshotToken !== first.snapshotToken))
    )
      throw new PersonalFinanceReportError(
        "O histórico mudou durante a exportação. Tente novamente.",
      );
    first ??= page;
    for (const entry of page.entries) {
      const key = `${entry.source}:${entry.id}`;
      if (identifiers.has(key) || !entry.occurredOn.startsWith(month))
        throw new PersonalFinanceReportError(
          "Não foi possível validar a paginação do relatório.",
        );
      identifiers.add(key);
      entries.push(entry);
    }
    if (entries.length > 10000)
      throw new PersonalFinanceReportError(
        "O mês excedeu o limite de 10 mil registros para exportação.",
      );
    if (!page.hasMore) break;
    if (page.entries.length !== 30)
      throw new PersonalFinanceReportError(
        "Não foi possível validar a paginação do relatório.",
      );
  }
  const sum = (source: "personal" | "shared", kind: "income" | "expense") =>
    entries
      .filter((entry) => entry.source === source && entry.kind === kind)
      .reduce((total, entry) => total + BigInt(entry.effectMinor), 0n);
  const income = sum("personal", "income"),
    privateExpense = sum("personal", "expense"),
    sharedExpense = sum("shared", "expense");
  if (
    income !== BigInt(first.incomeMinor) ||
    privateExpense !== BigInt(first.privateExpenseMinor) ||
    sharedExpense !== BigInt(first.sharedExpenseMinor) ||
    privateExpense + sharedExpense !== BigInt(first.expenseMinor) ||
    income - privateExpense - sharedExpense !== BigInt(first.resultMinor)
  )
    throw new PersonalFinanceReportError(
      "Os totais não correspondem aos registros do relatório. Atualize e tente novamente.",
    );
  return JSON.stringify(
    personalFinanceReportSchema.parse({
      schemaVersion: 2,
      reportType: "personal_month",
      exportedAt: new Date().toISOString(),
      actorUserId: first.actorUserId,
      month,
      summary: {
        incomeMinor: first.incomeMinor,
        privateExpenseMinor: first.privateExpenseMinor,
        sharedExpenseMinor: first.sharedExpenseMinor,
        expenseMinor: first.expenseMinor,
        resultMinor: first.resultMinor,
      },
      entries,
    }),
    null,
    2,
  );
}

export function downloadPersonalFinanceReport(content: string) {
  const report = personalFinanceReportSchema.parse(JSON.parse(content));
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = `gabio-meu-financeiro-${report.month}.json`;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
