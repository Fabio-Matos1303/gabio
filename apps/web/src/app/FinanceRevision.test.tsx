import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  PlanningCommand,
  PlanningOverview,
  PlanningProposal,
  FinanceGatewayCommand,
  FinanceCommandConfirmation,
} from "@gabio/contracts";
import { FinancePanel } from "./FinancePanel.js";
import { FinancePlanningPanel } from "./FinancePlanningPanel.js";
import { FinanceCategoryField } from "./FinanceCategoryField.js";
import type { AppGateway } from "../lib/app-gateway.js";
const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002",
  id = "22000000-0000-4000-8000-000000000001";
const overview: PlanningOverview = {
  schemaVersion: 1,
  month: "2026-11",
  budgetMinor: "50000",
  budgetVersion: 1,
  realizedMinor: "10000",
  plannedMinor: "8000",
  members: [
    { userId: a, displayName: "Pessoa A" },
    { userId: b, displayName: "Pessoa B" },
  ],
  categories: [],
  items: [
    {
      planId: id,
      version: 1,
      description: "Internet prevista",
      amountMinor: "8000",
      dueOn: "2026-11-10",
      cadence: "monthly",
      installment: null,
      count: 1,
      categoryId: null,
      eventId: null,
    },
  ],
};
const proposal: PlanningProposal = {
  schemaVersion: 1,
  proposalId: id,
  commandId: a,
  commandHash: "a".repeat(64),
  expiresAt: "2026-12-06T23:59:00Z",
  review: {
    operation: "create_plan",
    description: "Conta prevista",
    amountMinor: "10001",
    dueOn: "2026-11-10",
    expectedVersion: 0,
    cadence: "once",
    count: 1,
    categoryName: null,
    sharing: null,
  },
};
function gateway() {
  return {
    readFinancePlanning: vi.fn().mockResolvedValue(overview),
    prepareFinancePlanning: vi
      .fn()
      .mockImplementation(async (c: PlanningCommand) => ({
        ...proposal,
        commandId: c.commandId,
        review: { ...proposal.review, operation: c.type },
      })),
    confirmFinancePlanning: vi
      .fn()
      .mockImplementation(async (c: FinanceCommandConfirmation) => ({
        schemaVersion: 1,
        commandId: c.commandId,
        commandHash: c.confirmationHash,
        replayed: false,
        resourceId: id,
      })),
    readFinanceSharing: vi.fn().mockResolvedValue({
      schemaVersion: 2,
      actorUserId: a,
      month: "2026-11",
      revision: 1,
      expenseMinor: "10000",
      ownShareMinor: "5000",
      creditMinor: "0",
      hasMore: false,
      members: overview.members,
      categories: [],
      entries: [],
    }),
    prepareFinanceSharing: vi.fn(),
    confirmFinanceSharing: vi.fn(),
    loadFinance: vi.fn().mockResolvedValue({
      accounts: [],
      categories: [],
      transactions: [],
      budgets: [],
      recurrences: [],
    }),
    prepareFinanceCommand: vi
      .fn()
      .mockImplementation(async (c: FinanceGatewayCommand) => ({
        proposalId: id,
        commandId: c.commandId,
        commandHash: "b".repeat(64),
        expiresAt: "2026-12-06T23:59:00Z",
        summary: "Categoria",
        review: { operation: c.type },
      })),
    confirmFinanceCommand: vi
      .fn()
      .mockImplementation(async (c: FinanceCommandConfirmation) => ({
        commandId: c.commandId,
        commandHash: c.confirmationHash,
        replayed: false,
        affectedIds: [id],
      })),
  };
}
async function saveForecast() {
  const button = await screen.findByRole("button", { name: "Conta prevista" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Conta prevista" },
  });
  fireEvent.change(screen.getByLabelText("Valor (R$)"), {
    target: { value: "100,01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
}
async function category() {
  fireEvent.click(
    screen.getByRole("button", { name: "Criar ou gerenciar categorias" }),
  );
  fireEvent.change(screen.getByLabelText("Nome da categoria"), {
    target: { value: "Casa" },
  });
  fireEvent.click(
    within(
      screen.getByRole("dialog", { name: "Categorias da casa" }),
    ).getByRole("button", { name: "Salvar" }),
  );
}
function panel(g: ReturnType<typeof gateway>) {
  return (
    <FinancePlanningPanel
      gateway={g as unknown as AppGateway}
      initialMonth="2026-11"
      onHouse={vi.fn()}
      onLegacy={vi.fn()}
    />
  );
}
describe("simplified finance workspace", () => {
  it("shows a newly saved next-month bill in the future section without changing the selected month", async () => {
    const g = gateway();
    let saved = false;
    g.readFinancePlanning.mockImplementation(
      async ({ month }: { month: string }) => ({
        ...overview,
        month,
        items:
          saved && month === "2026-12"
            ? [
                {
                  ...overview.items[0]!,
                  description: "Conta futura sintética",
                  dueOn: "2026-12-05",
                  cadence: "once" as const,
                },
              ]
            : [],
        plannedMinor: saved && month === "2026-12" ? "8000" : "0",
      }),
    );
    g.confirmFinancePlanning.mockImplementation(
      async (c: FinanceCommandConfirmation) => {
        saved = true;
        return {
          schemaVersion: 1,
          commandId: c.commandId,
          commandHash: c.confirmationHash,
          replayed: false,
          resourceId: id,
        };
      },
    );
    render(panel(g));
    await screen.findByText("Nenhuma conta prevista neste mês.");
    fireEvent.click(screen.getByRole("button", { name: "Conta prevista" }));
    fireEvent.change(screen.getByLabelText("Descrição"), {
      target: { value: "Conta futura sintética" },
    });
    fireEvent.change(screen.getByLabelText("Valor (R$)"), {
      target: { value: "80,00" },
    });
    fireEvent.change(screen.getByLabelText("Primeiro vencimento"), {
      target: { value: "2026-12-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText("Planejamento atualizado.");
    const future = await screen.findByRole("region", {
      name: "dezembro de 2026",
    });
    expect(
      await within(future).findByText("Conta futura sintética"),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Selecionar mês: novembro de 2026" }),
    ).toBeVisible();
    expect(screen.getByText("Nenhuma conta prevista neste mês.")).toBeVisible();
  });
  it("keeps balance explanations in contextual help instead of permanent modal text", async () => {
    const g = gateway();
    render(<FinancePanel gateway={g as unknown as AppGateway} />);
    const view = await screen.findByRole("button", { name: "Ver acerto" });
    fireEvent.click(view);
    const dialog = screen.getByRole("dialog", { name: "Acerto entre vocês" });
    expect(
      within(dialog).queryByRole("heading", { name: "Acerto acumulado" }),
    ).toBeNull();
    expect(within(dialog).queryByRole("tooltip")).toBeNull();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Como o acerto é calculado" }),
    );
    expect(within(dialog).getByRole("tooltip")).toHaveTextContent(
      "Saldo de todo o histórico",
    );
    fireEvent.keyDown(
      within(dialog).getByRole("button", { name: "Como o acerto é calculado" }),
      { key: "Escape" },
    );
    expect(within(dialog).queryByRole("tooltip")).toBeNull();
    expect(dialog).toBeVisible();
  });
  it("saves a forecast in one action without requiring accounts or categories", async () => {
    const g = gateway();
    render(panel(g));
    await saveForecast();
    await screen.findByText("Planejamento atualizado.");
    expect(g.prepareFinancePlanning).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "create_plan",
        payload: expect.objectContaining({
          amountMinor: "10001",
          categoryId: null,
          cadence: "once",
          count: 1,
        }),
      }),
    );
    expect(g.confirmFinancePlanning).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Confirmar operação" }),
    ).toBeNull();
  });
  it("separates forecast, realized and budget commitments", async () => {
    const g = gateway();
    render(panel(g));
    await screen.findByText("R$ 320,00", { exact: false });
    expect(screen.getByText("Já realizado")).toBeVisible();
    expect(screen.getByText("Ainda previsto")).toBeVisible();
  });
  it("rejects excess percentage decimals without preparing a payment", async () => {
    const g = gateway();
    render(panel(g));
    fireEvent.click(
      await screen.findByRole("button", { name: /Internet prevista/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Registrar pagamento" }),
    );
    fireEvent.change(screen.getByLabelText("Divisão"), {
      target: { value: "percentage" },
    });
    fireEvent.change(screen.getByLabelText("Pessoa A (%)"), {
      target: { value: "50,005" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByRole("alert");
    expect(g.prepareFinancePlanning).not.toHaveBeenCalled();
  });
  it("retains uncertain planning save across hash navigation and retries the same operation", async () => {
    const g = gateway();
    let reject!: (e: Error) => void;
    g.confirmFinancePlanning.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const props = { gateway: g as unknown as AppGateway, active: true };
    const view = render(<FinancePanel {...props} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Planejamento" }),
    );
    await saveForecast();
    await waitFor(() =>
      expect(g.confirmFinancePlanning).toHaveBeenCalledTimes(1),
    );
    act(() => window.dispatchEvent(new Event("hashchange")));
    view.rerender(<FinancePanel {...props} active={false} />);
    await act(async () => reject(new Error("timeout")));
    view.rerender(<FinancePanel {...props} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await waitFor(() =>
      expect(g.confirmFinancePlanning).toHaveBeenCalledTimes(2),
    );
    expect(g.confirmFinancePlanning.mock.calls[0]).toEqual(
      g.confirmFinancePlanning.mock.calls[1],
    );
    expect(g.prepareFinancePlanning).toHaveBeenCalledTimes(1);
  });
  it("isolates category inputs and Escape preserves the expense draft", async () => {
    const g = gateway();
    render(<FinancePanel gateway={g as unknown as AppGateway} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar despesa" }),
    );
    fireEvent.change(screen.getByLabelText("Descrição"), {
      target: { value: "Rascunho sintético" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Criar ou gerenciar categorias" }),
    );
    expect(
      (screen.getByLabelText("Nome da categoria") as HTMLInputElement).form,
    ).toBeNull();
    const dialog = screen.getByRole("dialog", { name: "Categorias da casa" });
    fireEvent(dialog, new Event("cancel", { bubbles: true, cancelable: true }));
    await waitFor(() => expect(dialog).not.toHaveAttribute("open"));
    expect(screen.getByLabelText("Descrição")).toHaveValue(
      "Rascunho sintético",
    );
  });
  it("preserves the category save and ancestor while hidden", async () => {
    const g = gateway();
    let reject!: (e: Error) => void;
    g.confirmFinanceCommand.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const props = { gateway: g as unknown as AppGateway, active: true };
    const view = render(<FinancePanel {...props} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar despesa" }),
    );
    fireEvent.change(screen.getByLabelText("Descrição"), {
      target: { value: "Rascunho sintético" },
    });
    await category();
    await waitFor(() =>
      expect(g.confirmFinanceCommand).toHaveBeenCalledTimes(1),
    );
    act(() => window.dispatchEvent(new Event("hashchange")));
    view.rerender(<FinancePanel {...props} active={false} />);
    await act(async () => reject(new Error("timeout")));
    view.rerender(<FinancePanel {...props} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await screen.findByText("Categoria atualizada.");
    expect(g.confirmFinanceCommand.mock.calls[0]).toEqual(
      g.confirmFinanceCommand.mock.calls[1],
    );
    fireEvent.click(screen.getByRole("button", { name: "Fechar categorias" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Descrição")).toHaveValue(
        "Rascunho sintético",
      ),
    );
  });
  it("does not query another session after category completion arrives after unmount", async () => {
    const g = gateway();
    let resolve!: (v: unknown) => void;
    g.confirmFinanceCommand.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const onChange = vi.fn();
    const view = render(
      <FinanceCategoryField
        gateway={g as unknown as AppGateway}
        categories={[]}
        value=""
        onChange={onChange}
        active
        disabled={false}
      />,
    );
    await category();
    await waitFor(() =>
      expect(g.confirmFinanceCommand).toHaveBeenCalledTimes(1),
    );
    view.unmount();
    await act(async () => resolve({ affectedIds: [id] }));
    expect(g.loadFinance).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
  it("keeps catalogs and private finance out of primary navigation", async () => {
    const g = gateway();
    render(<FinancePanel gateway={g as unknown as AppGateway} />);
    await screen.findByRole("heading", { name: "Despesas da casa no mês" });
    expect(
      within(
        screen.getByRole("navigation", { name: "Seções financeiras" }),
      ).getAllByRole("button"),
    ).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Contas e categorias" }),
    ).toBeNull();
  });
  it("does not confirm a proposal bound to another command", async () => {
    const g = gateway();
    g.prepareFinancePlanning.mockResolvedValueOnce({
      ...proposal,
      commandId: b,
    });
    render(panel(g));
    await saveForecast();
    await screen.findByRole("alert");
    expect(g.confirmFinancePlanning).not.toHaveBeenCalled();
  });
  it("retains a category operation when its receipt does not match", async () => {
    const g = gateway();
    g.confirmFinanceCommand.mockResolvedValueOnce({
      commandId: a,
      commandHash: "x".repeat(64),
      replayed: false,
      affectedIds: [id],
    });
    render(
      <FinanceCategoryField
        gateway={g as unknown as AppGateway}
        categories={[]}
        value=""
        onChange={vi.fn()}
        active
        disabled={false}
      />,
    );
    await category();
    await screen.findByRole("button", { name: "Verificar salvamento" });
    expect(
      screen.getByRole("button", { name: "Fechar categorias" }),
    ).toBeDisabled();
  });
  it("preserves an accepted save during preparation while the route is hidden", async () => {
    const g = gateway();
    let deliver!: (p: PlanningProposal) => void;
    g.prepareFinancePlanning.mockReturnValueOnce(
      new Promise((r) => {
        deliver = r;
      }),
    );
    const props = { gateway: g as unknown as AppGateway, active: true };
    const view = render(<FinancePanel {...props} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Planejamento" }),
    );
    await saveForecast();
    await waitFor(() => expect(g.prepareFinancePlanning).toHaveBeenCalled());
    const command = g.prepareFinancePlanning.mock
      .calls[0]![0] as PlanningCommand;
    act(() => window.dispatchEvent(new Event("hashchange")));
    view.rerender(<FinancePanel {...props} active={false} />);
    await act(async () =>
      deliver({ ...proposal, commandId: command.commandId }),
    );
    await waitFor(() =>
      expect(g.confirmFinancePlanning).toHaveBeenCalledTimes(1),
    );
    view.rerender(<FinancePanel {...props} />);
    expect(
      screen.queryByRole("button", { name: "Confirmar operação" }),
    ).toBeNull();
  });
  it("does not confirm a proposal arriving after session controller unmount", async () => {
    const g = gateway();
    let deliver!: (p: PlanningProposal) => void;
    g.prepareFinancePlanning.mockReturnValueOnce(
      new Promise((r) => {
        deliver = r;
      }),
    );
    const view = render(panel(g));
    await saveForecast();
    await waitFor(() => expect(g.prepareFinancePlanning).toHaveBeenCalled());
    const command = g.prepareFinancePlanning.mock
      .calls[0]![0] as PlanningCommand;
    view.unmount();
    await act(async () =>
      deliver({ ...proposal, commandId: command.commandId }),
    );
    expect(g.confirmFinancePlanning).not.toHaveBeenCalled();
  });
  it("keeps the same planning save when its receipt is mismatched", async () => {
    const g = gateway();
    g.confirmFinancePlanning.mockResolvedValueOnce({
      schemaVersion: 1,
      commandId: b,
      commandHash: "a".repeat(64),
      replayed: false,
      resourceId: id,
    });
    render(panel(g));
    await saveForecast();
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await screen.findByText("Planejamento atualizado.");
    expect(g.confirmFinancePlanning.mock.calls[0]).toEqual(
      g.confirmFinancePlanning.mock.calls[1],
    );
    expect(g.prepareFinancePlanning).toHaveBeenCalledTimes(1);
  });
});
