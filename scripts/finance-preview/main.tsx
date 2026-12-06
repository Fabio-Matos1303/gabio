// Local synthetic preview. No network clients, credentials or persistence.
import { createRoot } from "react-dom/client";
import { planningGateway } from "./planning";
import { useState, useEffect } from "react";
import { HomeInsights } from "../../apps/web/src/app/HomeInsights";
import { useKeyboardViewport } from "../../apps/web/src/app/use-keyboard-viewport";
import { FinancePanel } from "../../apps/web/src/app/FinancePanel";
import { FinanceBackupControl } from "../../apps/web/src/app/FinanceBackupControl";
import { BottomNavigation } from "../../apps/web/src/app/BottomNavigation";
import { allocateSharedExpense } from "@gabio/domain";
import {
  sharedFinanceBackupSchema,
  splitPreferenceCommandSchema,
  type SplitPreference,
  type SplitPreferenceProposal,
  sharingCommandSchema,
  type SharingCommand,
  type SharingOverview,
  type SharingProposal,
  type PersonalFinanceEntry,
  type PersonalFinanceOverview,
  type PersonalFinanceQuery,
  type FinanceGatewayCommand,
  type FinanceCommandConfirmation,
  type FinanceCommandProposal,
  type FinanceAmendmentCommand,
  type FinanceCashQuery,
} from "@gabio/contracts";
import type {
  AppGateway,
  FinanceTransaction,
} from "../../apps/web/src/lib/app-gateway";
import "../../apps/web/src/styles.css";

const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002";
let ownSplitPreference: SplitPreference = {
  schemaVersion: 1,
  actorUserId: a,
  otherUserId: b,
  version: 0,
  splitMethod: "equal",
  ownBasisPoints: 5000,
  applicable: true,
};
const preferenceProposals = new Map<string, SplitPreferenceProposal>();
const snapshot: SharingOverview = {
  schemaVersion: 2,
  actorUserId: a,
  month: "2026-11",
  revision: 1,
  expenseMinor: "38000",
  ownShareMinor: "19000",
  creditMinor: "-11000",
  hasMore: false,
  members: [
    { userId: a, displayName: "Pessoa A" },
    { userId: b, displayName: "Pessoa B" },
  ],
  categories: [{ id: "33000000-0000-4000-8000-000000000001", name: "Mercado" }],
  entries: [
    {
      id: "22000000-0000-4000-8000-000000000001",
      kind: "expense",
      createdBy: b,
      payerUserId: b,
      toUserId: null,
      description: "Compra do mercado para a semana",
      amountMinor: "30000",
      occurredOn: "2026-11-20",
      categoryId: "33000000-0000-4000-8000-000000000001",
      categoryName: "Mercado",
      reversalOfId: null,
      reversed: false,
      shares: [
        { userId: a, amountMinor: "15000" },
        { userId: b, amountMinor: "15000" },
      ],
    },
    {
      id: "22000000-0000-4000-8000-000000000002",
      kind: "expense",
      createdBy: a,
      payerUserId: a,
      toUserId: null,
      description: "Internet da casa",
      amountMinor: "8000",
      occurredOn: "2026-11-19",
      categoryId: null,
      categoryName: null,
      reversalOfId: null,
      reversed: false,
      shares: [
        { userId: a, amountMinor: "4000" },
        { userId: b, amountMinor: "4000" },
      ],
    },
  ],
};
const importedTransactions: FinanceTransaction[] = [];
const financeCommands = new Map<string, FinanceGatewayCommand>();
const financeProposals = new Map<string, FinanceCommandProposal>();
const financeConfirmedIds = new Set<string>();
const financeCanonicalCommands = new Map<string, string>();
const createdCategories: {
  id: string;
  name: string;
  kind: "income" | "expense" | "both";
  visibility: "private" | "household";
  version: number;
}[] = [];
const gateway = {
  ...planningGateway,
  readFinanceCashLink: async (eventId: string) => ({
    schemaVersion: 3,
    eventId,
    status: "unlinked",
    cashEntryId: null,
    accountId: null,
    accountName: null,
    accounts: [
      {
        id: "55000000-0000-4000-8000-000000000001",
        name: "Minha conta pessoal",
      },
    ],
  }),
  readFinanceCash: async (query: FinanceCashQuery) => ({
    schemaVersion: 3,
    actorUserId: a,
    month: query.month,
    snapshotToken: "a".repeat(64),
    incomeMinor: "100000",
    expenseMinor: "20000",
    netMinor: "80000",
    hasMore: false,
    entries: [
      {
        id: "66000000-0000-4000-8000-000000000001",
        source: "personal",
        accountName: "Minha conta pessoal",
        direction: "income",
        amountMinor: "100000",
        occurredOn: "2026-11-20",
        description: "Receita pessoal sintética",
        originEventId: null,
        reversalOfId: null,
        canReconcile: false,
      },
      {
        id: "66000000-0000-4000-8000-000000000002",
        source: "personal",
        accountName: "Minha conta pessoal",
        direction: "expense",
        amountMinor: "20000",
        occurredOn: "2026-11-20",
        description: "Despesa pessoal sintética",
        originEventId: null,
        reversalOfId: null,
        canReconcile: false,
      },
    ],
  }),
  prepareFinanceAmendment: async (command: FinanceAmendmentCommand) => {
    const input =
      command.type === "replace_shared_expense"
        ? command.payload.expense
        : null;
    const original =
      "eventId" in command.payload
        ? snapshot.entries.find((entry) => entry.id === command.payload.eventId)
        : undefined;
    const shares = input ? allocateSharedExpense(input) : [];
    const before = BigInt(snapshot.creditMinor),
      newDelta = input
        ? BigInt(input.amountMinor) -
          BigInt(shares.find((share) => share.userId === a)!.amountMinor)
        : 0n;
    const oldDelta = original
      ? BigInt(original.amountMinor) -
        BigInt(
          original.shares.find((share) => share.userId === a)?.amountMinor ??
            "0",
        )
      : 0n;
    return {
      schemaVersion: 3,
      proposalId: crypto.randomUUID(),
      commandId: command.commandId,
      commandHash: "c".repeat(64),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      review: {
        operation: command.type,
        description:
          input?.description ??
          original?.description ??
          "Conciliação sintética",
        reason: "reason" in command.payload ? command.payload.reason : null,
        amountMinor: input?.amountMinor ?? original?.amountMinor ?? "10000",
        originalAmountMinor: input ? (original?.amountMinor ?? null) : null,
        occurredOn: input?.occurredOn ?? original?.occurredOn ?? "2026-11-28",
        accountName:
          command.type === "replace_shared_expense" &&
          !command.payload.paymentAccountId
            ? null
            : "Minha conta pessoal",
        originalAccountName: null,
        categoryName: null,
        direction:
          command.type === "replace_shared_expense" &&
          !command.payload.paymentAccountId
            ? null
            : "expense",
        shares,
        creditBeforeMinor: before.toString(),
        creditAfterMinor: (input
          ? before + newDelta - oldDelta
          : before
        ).toString(),
      },
    };
  },
  confirmFinanceAmendment: async () => ({
    schemaVersion: 3,
    resultId: crypto.randomUUID(),
    replayed: false,
  }),
  listTasks: async () => [],
  readPersonalFinance: async (
    query: PersonalFinanceQuery,
  ): Promise<PersonalFinanceOverview> => {
    const own = "55000000-0000-4000-8000-000000000001";
    const privateEntry = (
      id: string,
      kind: "income" | "expense",
      value: string,
      description: string,
    ): PersonalFinanceEntry => ({
      id,
      source: "personal",
      kind,
      description,
      amountMinor: value,
      effectMinor: value,
      occurredOn: "2026-11-20",
      recordedOn: "2026-11-20",
      categoryName: null,
      accountId: own,
      accountName: "Minha conta pessoal",
      reversalOfId: null,
      reversed: false,
    });
    const all: PersonalFinanceEntry[] = [
      privateEntry(
        "66000000-0000-4000-8000-000000000001",
        "income",
        "100000",
        "Receita pessoal sintética",
      ),
      privateEntry(
        "66000000-0000-4000-8000-000000000002",
        "expense",
        "20000",
        "Despesa pessoal sintética",
      ),
      ...snapshot.entries.map((event): PersonalFinanceEntry => ({
        id: event.id,
        source: "shared",
        kind: "expense",
        description: event.description,
        amountMinor: event.shares.find((share) => share.userId === a)!
          .amountMinor,
        effectMinor: event.shares.find((share) => share.userId === a)!
          .amountMinor,
        occurredOn: event.occurredOn,
        recordedOn: event.occurredOn,
        categoryName: event.categoryName,
        accountId: null,
        accountName: null,
        reversalOfId: null,
        reversed: false,
      })),
    ].filter((entry) => entry.occurredOn.startsWith(query.month));
    const filtered = all.filter(
      (entry) =>
        (query.kind === "all" || entry.kind === query.kind) &&
        entry.description.toLowerCase().includes(query.search.toLowerCase()),
    );
    const populated = all.length > 0;
    return {
      schemaVersion: 2,
      actorUserId: a,
      month: query.month,
      snapshotToken: "a".repeat(64),
      incomeMinor: populated ? "100000" : "0",
      privateExpenseMinor: populated ? "20000" : "0",
      sharedExpenseMinor: populated ? "19000" : "0",
      expenseMinor: populated ? "39000" : "0",
      resultMinor: populated ? "61000" : "0",
      creditMinor: "-11000",
      entries: filtered.slice(query.offset, query.offset + 30),
      hasMore: filtered.length > query.offset + 30,
      accounts: [{ id: own, name: "Minha conta pessoal" }],
      categories: [],
    };
  },
  loadFinance: async () => ({
    accounts: [
      {
        id: "55000000-0000-4000-8000-000000000001",
        name: "Conta de exemplo",
        accountType: "checking",
        visibility: "private",
        isArchived: false,
        version: 1,
      },
    ],
    categories: [
      ...createdCategories,
      {
        id: "33000000-0000-4000-8000-000000000001",
        name: "Mercado",
        kind: "expense",
        visibility: "household",
        isArchived: false,
        version: 1,
      },
    ],
    transactions: [
      {
        id: "77000000-0000-4000-8000-000000000001",
        accountId: "55000000-0000-4000-8000-000000000001",
        categoryId: null,
        direction: "expense",
        amountMinor: "2350",
        currencyCode: "BRL",
        description: "Despesa sintética de exemplo",
        occurredOn: "2026-11-20",
        visibility: "private",
        status: "posted",
        reversalOfId: null,
      },
      ...importedTransactions,
    ],
    budgets: [],
    recurrences: [],
  }),
  prepareFinanceCommand: async (command: FinanceGatewayCommand) => {
    const canonical = JSON.stringify(command);
    const previous = financeCanonicalCommands.get(command.commandId);
    if (previous && previous !== canonical)
      throw new Error("Referência sintética já utilizada com outro conteúdo.");
    financeCanonicalCommands.set(command.commandId, canonical);
    financeCommands.set(command.commandId, command);
    const proposal: FinanceCommandProposal = {
      proposalId: crypto.randomUUID(),
      commandId: command.commandId,
      commandHash: "b".repeat(64),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      summary: "Operação pessoal",
      review: {
        operation: command.type,
        ...("name" in command.payload
          ? { categoryName: command.payload.name }
          : {}),
        description:
          "description" in command.payload
            ? command.payload.description
            : "Conta privada",
        accountName: "Minha conta pessoal",
        visibility:
          "visibility" in command.payload
            ? command.payload.visibility
            : "private",
        ...("accountId" in command.payload
          ? { targetId: command.payload.accountId }
          : {}),
        ...("amountMinor" in command.payload
          ? { amountMinor: String(command.payload.amountMinor) }
          : {}),
        ...("direction" in command.payload
          ? { direction: command.payload.direction }
          : {}),
        ...("occurredOn" in command.payload
          ? { date: command.payload.occurredOn }
          : {}),
      },
    };
    financeProposals.set(proposal.proposalId, proposal);
    return proposal;
  },
  confirmFinanceCommand: async (input: FinanceCommandConfirmation) => {
    const proposal = financeProposals.get(input.proposalId);
    if (
      !proposal ||
      proposal.commandId !== input.commandId ||
      proposal.commandHash !== input.confirmationHash
    )
      throw new Error("Revisão sintética inválida.");
    const replayed = financeConfirmedIds.has(input.commandId);
    financeConfirmedIds.add(input.commandId);
    const command = financeCommands.get(input.commandId);
    if (!replayed && command?.type === "create_transaction")
      importedTransactions.push({
        id: input.commandId,
        ...command.payload,
        amountMinor: String(command.payload.amountMinor),
        status: "posted",
        reversalOfId: null,
      });
    if (!replayed && command?.type === "create_category")
      createdCategories.push({
        id: input.commandId,
        ...command.payload,
        version: 1,
      });
    return {
      commandId: input.commandId,
      commandHash: input.confirmationHash,
      replayed,
      affectedIds: [input.commandId],
    };
  },
  readFinanceSharing: async () => structuredClone(snapshot),
  readFinanceHousehold: async (query) => ({
    ...structuredClone(snapshot),
    month: query.month,
    snapshotToken: "c".repeat(64),
    nextCursor: null,
    filterCategories: snapshot.categories,
    entries: snapshot.entries.filter(
      (e) =>
        (query.kind === "all" || e.kind === query.kind) &&
        (!query.categoryId || e.categoryId === query.categoryId) &&
        (!query.payerUserId || e.payerUserId === query.payerUserId) &&
        (query.status === "all" ||
          (query.status === "active" && !e.reversed && !e.reversalOfId) ||
          (query.status === "reversed" && (e.reversed || e.reversalOfId))) &&
        e.description
          .toLocaleLowerCase("pt-BR")
          .includes(query.search.toLocaleLowerCase("pt-BR")),
    ),
  }),
  readOwnSplitPreference: async () => structuredClone(ownSplitPreference),
  prepareSplitPreference: async (input) => {
    const c = splitPreferenceCommandSchema.parse(input);
    const proposal: SplitPreferenceProposal = {
      schemaVersion: 1,
      proposalId: crypto.randomUUID(),
      commandId: c.commandId,
      commandHash: "d".repeat(64),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      review: {
        otherUserId: b,
        otherDisplayName: "Pessoa B",
        splitMethod: c.payload.splitMethod,
        ownBasisPoints: c.payload.ownBasisPoints,
        otherBasisPoints: 10000 - c.payload.ownBasisPoints,
        expectedVersion: c.payload.expectedVersion,
      },
    };
    preferenceProposals.set(proposal.proposalId, proposal);
    return proposal;
  },
  confirmSplitPreference: async (confirmation) => {
    const proposal = preferenceProposals.get(confirmation.proposalId);
    if (!proposal || proposal.commandHash !== confirmation.confirmationHash)
      throw new Error("Synthetic invalid confirmation");
    ownSplitPreference = {
      ...ownSplitPreference,
      version: proposal.review.expectedVersion + 1,
      splitMethod: proposal.review.splitMethod,
      ownBasisPoints: proposal.review.ownBasisPoints,
    };
    return {
      schemaVersion: 1,
      commandId: confirmation.commandId,
      commandHash: confirmation.confirmationHash,
      replayed: false,
      version: ownSplitPreference.version,
    };
  },
  exportSharedFinance: async () =>
    sharedFinanceBackupSchema.parse({
      format: "gabio.finance.shared",
      schemaVersion: 2,
      currencyUnit: "minor",
      householdId: "44000000-0000-4000-8000-000000000001",
      exportedBy: a,
      exportedAt: new Date().toISOString(),
      memberUserIds: [a, b],
      categories: [],
      replacements: [],
      events: snapshot.entries.map((e) => ({
        id: e.id,
        created_by: e.createdBy,
        payer_user_id: e.payerUserId,
        to_user_id: e.toUserId,
        kind: e.kind,
        description: e.description,
        amount_minor: e.amountMinor,
        currency_code: "BRL",
        occurred_on: e.occurredOn,
        category_id: null,
        split_method: e.kind === "expense" ? "fixed" : null,
        reversal_of_id: e.reversalOfId,
        created_at: "2026-11-20T12:00:00Z",
      })),
      shares: snapshot.entries.flatMap((e) =>
        e.shares.map((s) => ({
          event_id: e.id,
          user_id: s.userId,
          amount_minor: s.amountMinor,
        })),
      ),
    }),
  prepareFinanceSharing: async (input: SharingCommand) => {
    const command = sharingCommandSchema.parse(input);
    const expense =
      command.type === "create_shared_expense" ? command.payload : null;
    const shares = expense ? allocateSharedExpense(expense) : [];
    const delta = expense
      ? BigInt(expense.amountMinor) -
        BigInt(shares.find((share) => share.userId === a)!.amountMinor)
      : command.type === "create_settlement"
        ? BigInt(command.payload.amountMinor)
        : -4000n;
    const proposal: SharingProposal = {
      schemaVersion: 2,
      proposalId: crypto.randomUUID(),
      commandId: command.commandId,
      commandHash: "a".repeat(64),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      review: {
        operation: command.type,
        description: expense?.description ?? "Acerto entre pessoas",
        amountMinor:
          "amountMinor" in command.payload
            ? command.payload.amountMinor
            : "30000",
        occurredOn:
          "occurredOn" in command.payload
            ? command.payload.occurredOn
            : "2026-11-28",
        shares,
        creditBeforeMinor: "-11000",
        creditAfterMinor: (-11000n + delta).toString(),
        categoryName: expense?.categoryId ? "Mercado" : null,
        toUserId: command.type === "create_settlement" ? b : null,
      },
    };
    return proposal;
  },
  confirmFinanceSharing: async () => ({
    schemaVersion: 2,
    eventId: crypto.randomUUID(),
    revision: 2,
    replayed: false,
  }),
} as unknown as AppGateway;
function FinancePreview() {
  useKeyboardViewport();
  const [page, setPage] = useState<"finance" | "home" | "settings">(
    location.hash === "#inicio"
      ? "home"
      : location.hash === "#configuracoes"
        ? "settings"
        : "finance",
  );
  useEffect(() => {
    const listener = () =>
      setPage(
        location.hash === "#inicio"
          ? "home"
          : location.hash === "#configuracoes"
            ? "settings"
            : "finance",
      );
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  return (
    <main className="app-shell">
      <p>Dados de exemplo</p>
      {page === "finance" ? (
        <FinancePanel gateway={gateway} />
      ) : page === "settings" ? (
        <>
          <h2>Ajustes</h2>
          <div className="settings-grid">
            <FinanceBackupControl gateway={gateway} active disabled={false} />
          </div>
        </>
      ) : (
        <HomeInsights gateway={gateway} />
      )}
      <BottomNavigation page={page} taskMvp={false} />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<FinancePreview />);
