// Synthetic fixtures only. Real planning calculations are covered by PostgreSQL tests.
import {
  planningCommandSchema,
  planningOverviewSchema,
  planningProposalSchema,
  type PlanningProposal,
} from "@gabio/contracts";
import type { AppGateway } from "../../apps/web/src/lib/app-gateway";
const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002";
const month = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bahia",
  year: "numeric",
  month: "2-digit",
})
  .format(new Date())
  .slice(0, 7);
const state = planningOverviewSchema.parse({
  schemaVersion: 1,
  month,
  budgetMinor: "250000",
  budgetVersion: 1,
  realizedMinor: "38000",
  plannedMinor: "24000",
  members: [
    { userId: a, displayName: "Pessoa A" },
    { userId: b, displayName: "Pessoa B" },
  ],
  categories: [],
  items: [
    {
      planId: "71000000-0000-4000-8000-000000000001",
      version: 1,
      description: "Internet prevista",
      amountMinor: "8000",
      dueOn: `${month}-10`,
      cadence: "monthly",
      installment: null,
      count: 1,
      categoryId: null,
      eventId: null,
    },
    {
      planId: "71000000-0000-4000-8000-000000000002",
      version: 1,
      description: "Mesa da casa",
      amountMinor: "16000",
      dueOn: `${month}-15`,
      cadence: "installments",
      installment: 2,
      count: 3,
      categoryId: null,
      eventId: null,
    },
  ],
});
const proposals = new Map<
  string,
  {
    proposal: PlanningProposal;
    command: ReturnType<typeof planningCommandSchema.parse>;
  }
>();
const receipts = new Map<string, unknown>();
export const planningGateway: Partial<AppGateway> = {
  readFinancePlanning: async (query) => ({
    ...structuredClone(state),
    month: query.month,
    items: state.items.map((i) => ({
      ...i,
      dueOn: `${query.month}${i.dueOn.slice(7)}`,
    })),
  }),
  prepareFinancePlanning: async (input) => {
    const c = planningCommandSchema.parse(input),
      item =
        "planId" in c.payload
          ? state.items.find((i) => i.planId === c.payload.planId)
          : null;
    const amount =
      "amountMinor" in c.payload
        ? c.payload.amountMinor
        : (item?.amountMinor ?? "0");
    const proposal = planningProposalSchema.parse({
      schemaVersion: 1,
      proposalId: crypto.randomUUID(),
      commandId: c.commandId,
      commandHash: "e".repeat(64),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      review: {
        operation: c.type,
        description:
          c.type === "create_plan"
            ? c.payload.description
            : c.type === "set_household_budget"
              ? "Orçamento da casa"
              : (item?.description ?? "Conta prevista"),
        amountMinor: amount,
        dueOn: "dueOn" in c.payload ? c.payload.dueOn : null,
        expectedVersion:
          "expectedVersion" in c.payload ? c.payload.expectedVersion : 0,
        cadence:
          c.type === "create_plan"
            ? c.payload.cadence
            : (item?.cadence ?? null),
        count:
          c.type === "create_plan" ? c.payload.count : (item?.count ?? null),
        categoryName: null,
        sharing:
          c.type === "pay_plan"
            ? {
                operation: "create_shared_expense",
                description: item?.description ?? "Pagamento sintético",
                amountMinor: amount,
                occurredOn: c.payload.occurredOn,
                shares: [
                  { userId: a, amountMinor: (BigInt(amount) / 2n).toString() },
                  {
                    userId: b,
                    amountMinor: (
                      BigInt(amount) -
                      BigInt(amount) / 2n
                    ).toString(),
                  },
                ],
                creditBeforeMinor: "-11000",
                creditAfterMinor: "-7000",
                categoryName: null,
                toUserId: null,
              }
            : null,
      },
    });
    proposals.set(proposal.proposalId, { proposal, command: c });
    return proposal;
  },
  confirmFinancePlanning: async (c) => {
    if (receipts.has(c.commandId)) return receipts.get(c.commandId);
    const row = proposals.get(c.proposalId);
    if (!row || row.proposal.commandHash !== c.confirmationHash)
      throw Error("Synthetic invalid confirmation");
    const command = row.command;
    if (command.type === "set_household_budget") {
      state.budgetMinor = command.payload.amountMinor;
      state.budgetVersion++;
    }
    if (command.type === "create_plan")
      state.items.push({
        planId: crypto.randomUUID(),
        version: 1,
        description: command.payload.description,
        amountMinor: command.payload.amountMinor,
        dueOn: command.payload.dueOn,
        cadence: command.payload.cadence,
        count: command.payload.count,
        installment: command.payload.cadence === "installments" ? 1 : null,
        categoryId: command.payload.categoryId,
        eventId: null,
      });
    if (command.type === "archive_plan")
      state.items = state.items.filter(
        (i) => i.planId !== command.payload.planId,
      );
    if (command.type === "pay_plan") {
      const item = state.items.find((i) => i.planId === command.payload.planId);
      if (item) item.eventId = crypto.randomUUID();
      state.realizedMinor = (
        BigInt(state.realizedMinor) + BigInt(command.payload.amountMinor)
      ).toString();
    }
    state.plannedMinor = state.items
      .reduce(
        (total, i) => total + (i.eventId ? 0n : BigInt(i.amountMinor)),
        0n,
      )
      .toString();
    const receipt = {
      schemaVersion: 1,
      commandId: c.commandId,
      commandHash: c.confirmationHash,
      replayed: false,
      resourceId: null,
    };
    receipts.set(c.commandId, receipt);
    return receipt;
  },
};
