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
  FinanceGatewayCommand,
  PersonalFinanceOverview,
} from "@gabio/contracts";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { FinancePersonalPanel } from "./FinancePersonalPanel.js";

const a = "11000000-0000-4000-8000-000000000001",
  account = "33000000-0000-4000-8000-000000000001";
const snapshot: PersonalFinanceOverview = {
  schemaVersion: 2,
  actorUserId: a,
  month: "2026-11",
  snapshotToken: "a".repeat(64),
  incomeMinor: "100000",
  privateExpenseMinor: "20000",
  sharedExpenseMinor: "15000",
  expenseMinor: "35000",
  resultMinor: "65000",
  creditMinor: "9000",
  hasMore: false,
  accounts: [{ id: account, name: "Conta pessoal A" }],
  categories: [],
  entries: [
    {
      id: "22000000-0000-4000-8000-000000000001",
      source: "personal",
      description: "Compra pessoal sintética",
      kind: "expense",
      amountMinor: "20000",
      effectMinor: "20000",
      occurredOn: "2026-11-20",
      recordedOn: "2026-11-20",
      accountId: account,
      accountName: "Conta pessoal A",
      categoryName: null,
      reversalOfId: null,
      reversed: false,
    },
  ],
};
function setup(initial = snapshot) {
  const read = vi.fn().mockResolvedValue(initial);
  const prepare = vi
    .fn()
    .mockImplementation(async (command: FinanceGatewayCommand) => ({
      proposalId: crypto.randomUUID(),
      commandId: command.commandId,
      commandHash: "b".repeat(64),
      expiresAt: "2026-11-28T23:59:00Z",
      summary: "Revisão pessoal",
      review: {
        operation: command.type,
        description: "Compra pessoal sintética",
        amountMinor: "10001",
        date: "2026-11-20",
        visibility: "private",
        accountName: "Conta pessoal A",
      },
    }));
  const confirm = vi.fn().mockResolvedValue({});
  const gateway = {
    readPersonalFinance: read,
    prepareFinanceCommand: prepare,
    confirmFinanceCommand: confirm,
  } as unknown as AppGateway;
  const onHouse = vi.fn();
  const view = render(
    <FinancePersonalPanel
      gateway={gateway}
      initialMonth="2026-11"
      onHouse={onHouse}
      onLegacy={vi.fn()}
    />,
  );
  return { read, prepare, confirm, gateway, onHouse, view };
}
async function prepareExpense() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Registrar despesa pessoal" }),
  );
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Compra pessoal sintética" },
  });
  fireEvent.change(screen.getByLabelText("Valor (R$)"), {
    target: { value: "100,01" },
  });
  fireEvent.change(screen.getByLabelText("Data"), {
    target: { value: "2026-11-20" },
  });
  fireEvent.change(screen.getByLabelText("Conta privada"), {
    target: { value: account },
  });
  fireEvent.click(screen.getByRole("button", { name: "Revisar operação" }));
  await screen.findByRole("button", { name: "Confirmar operação" });
}
describe("integrated personal finance", () => {
  it("keeps personal confirmation identifiers while hidden and reconciles before new commands", async () => {
    const { view, gateway, onHouse, prepare, confirm } = setup();
    const pending = vi.fn();
    let reject: (error: Error) => void = () => undefined;
    const props = {
      gateway,
      initialMonth: "2026-11",
      onHouse,
      onLegacy: vi.fn(),
      onPendingChange: pending,
    };
    view.rerender(<FinancePersonalPanel {...props} active={true} />);
    confirm.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    await prepareExpense();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    expect(pending).toHaveBeenCalledWith(true);
    view.rerender(<FinancePersonalPanel {...props} active={false} />);
    expect(view.container.querySelector("dialog")).not.toHaveAttribute("open");
    await act(async () => reject(new Error("timeout while hidden")));
    view.rerender(<FinancePersonalPanel {...props} active={true} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar confirmação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(pending).toHaveBeenLastCalledWith(false);
  });
  it("shows own receipts, combined expenses and result without calling them bank balance", async () => {
    setup();
    await screen.findByRole("heading", { name: "Meu resultado do mês" });
    expect(screen.getByText("R$ 650,00")).toBeVisible();
    expect(screen.getByText("Pessoais: R$ 200,00")).toBeVisible();
    expect(screen.getByText("Minha parte na casa: R$ 150,00")).toBeVisible();
  });
  it("creates a strictly private expense with exact cents and reviews it before execution", async () => {
    const { prepare, confirm } = setup();
    await prepareExpense();
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "create_transaction",
      payload: {
        visibility: "private",
        accountId: account,
        amountMinor: 10001,
        direction: "expense",
      },
    });
    expect(
      screen.getByText("Privada, acessível somente por você"),
    ).toBeVisible();
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByLabelText("Valor (R$)")).toHaveValue("100,01");
  });
  it("records income with the same private ownership boundary", async () => {
    const { prepare } = setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar receita" }),
    );
    fireEvent.change(screen.getByLabelText("Descrição"), {
      target: { value: "Receita sintética" },
    });
    fireEvent.change(screen.getByLabelText("Valor (R$)"), {
      target: { value: "1000" },
    });
    fireEvent.change(screen.getByLabelText("Conta privada"), {
      target: { value: account },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar operação" }));
    await waitFor(() => expect(prepare).toHaveBeenCalled());
    expect(prepare.mock.calls[0]![0].payload).toMatchObject({
      direction: "income",
      visibility: "private",
      amountMinor: 100000,
    });
  });
  it("keeps the same proposal after timeout and blocks another command", async () => {
    const { confirm, prepare } = setup();
    confirm.mockRejectedValueOnce(new Error("timeout"));
    await prepareExpense();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    const retry = await screen.findByRole("button", {
      name: "Verificar confirmação",
    });
    expect(screen.getByRole("button", { name: "Fechar" })).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("restarts review after a definitive conflict", async () => {
    const { confirm } = setup();
    confirm.mockRejectedValueOnce(new GatewayError("expired", "conflict"));
    await prepareExpense();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await screen.findByText(
      "A revisão venceu ou os dados mudaram. Abra a operação e revise novamente.",
    );
  });
  it("restarts a paginated list when the personal snapshot changes", async () => {
    const { read } = setup({ ...snapshot, hasMore: true });
    await screen.findByRole("button", { name: "Carregar mais" });
    read.mockResolvedValueOnce({
      ...snapshot,
      snapshotToken: "c".repeat(64),
      entries: [],
    });
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText("O histórico mudou. A lista foi atualizada.");
    expect(read).toHaveBeenCalledTimes(3);
    expect(
      screen.getAllByRole("button", { name: /Compra pessoal sintética/ }),
    ).toHaveLength(1);
  });
  it("does not show zero as confirmed finance after a failed query", async () => {
    const { read } = setup();
    await screen.findByRole("heading", { name: "Minhas receitas" });
    read.mockRejectedValueOnce(new Error("offline"));
    fireEvent.change(screen.getByLabelText("Mês"), {
      target: { value: "2026-10" },
    });
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("R$ 0,00")).toBeNull();
  });
  it("ignores a late response from the previous filter", async () => {
    const { read } = setup();
    await screen.findByRole("heading", { name: "Minhas receitas" });
    let deliver: (value: PersonalFinanceOverview) => void = () => undefined;
    read.mockReturnValueOnce(
      new Promise<PersonalFinanceOverview>((resolve) => {
        deliver = resolve;
      }),
    );
    fireEvent.change(screen.getByLabelText("Mês"), {
      target: { value: "2026-10" },
    });
    fireEvent.change(screen.getByLabelText("Mês"), {
      target: { value: "2026-09" },
    });
    await screen.findByText("R$ 650,00");
    await act(async () => deliver({ ...snapshot, resultMinor: "999999" }));
    expect(screen.queryByText("R$ 9.999,99")).toBeNull();
  });
  it("routes shared participation management to the house instead of reversing it as a personal entry", async () => {
    const entry = {
      ...snapshot.entries[0]!,
      source: "shared" as const,
      accountId: null,
      accountName: null,
    };
    const { onHouse } = setup({ ...snapshot, entries: [entry] });
    fireEvent.click(
      await screen.findByRole("button", { name: /Compra pessoal sintética/ }),
    );
    expect(
      within(screen.getByRole("dialog")).queryByRole("button", {
        name: "Revisar estorno",
      }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerenciar na Casa" }));
    expect(onHouse).toHaveBeenCalledWith("2026-11");
  });
});
