import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FinancePanel } from "./FinancePanel.js";
import {
  GatewayError,
  type FinanceSnapshot,
  type AppGateway,
} from "../lib/app-gateway.js";
const accountId = "50000000-0000-4000-8000-000000000020";
const categoryId = "50000000-0000-4000-8000-000000000030";
function setup() {
  const snapshot: FinanceSnapshot = {
    accounts: [
      {
        id: accountId,
        name: "Conta sintética",
        accountType: "checking",
        currencyCode: "BRL",
        visibility: "private",
        version: 3,
      },
    ],
    categories: [],
    transactions: [],
    budgets: [],
    recurrences: [],
  };
  const prepare = vi.fn().mockImplementation(async (command) => ({
    commandId: command.commandId,
    proposalId: "50000000-0000-4000-8000-000000000001",
    commandHash: "a".repeat(64),
    summary: "Operação sintética",
    review: { operation: command.type },
  }));
  const confirm = vi.fn().mockImplementation(async (input) => ({
    commandId: input.commandId,
    commandHash: input.confirmationHash,
    replayed: false,
    affectedIds: [categoryId],
  }));
  const gateway = {
    loadFinance: vi.fn().mockResolvedValue(snapshot),
    prepareFinanceCommand: prepare,
    confirmFinanceCommand: confirm,
  } as unknown as AppGateway;
  return {
    prepare,
    confirm,
    gateway,
    snapshot,
    ...render(<FinancePanel gateway={gateway} />),
  };
}
async function accountForm() {
  fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
  fireEvent.click(await screen.findByRole("button", { name: "Nova conta" }));
  fireEvent.change(screen.getByLabelText("Nome"), {
    target: { value: "Nova conta sintética" },
  });
}
async function entryForm() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Novo lançamento" }),
  );
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: accountId },
  });
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Compra sintética" },
  });
  fireEvent.change(screen.getByLabelText("Valor (R$)"), {
    target: { value: "23.50" },
  });
  fireEvent.change(screen.getByLabelText("Data"), {
    target: { value: "2026-12-01" },
  });
}
async function categoryForm() {
  await entryForm();
  fireEvent.click(
    screen.getByRole("button", { name: "Criar categoria neste lançamento" }),
  );
  fireEvent.change(screen.getByLabelText("Nome da categoria"), {
    target: { value: "Categoria sintética" },
  });
}
function save(name = "Salvar") {
  fireEvent.click(screen.getByRole("button", { name }));
}
describe("direct financial form saving", () => {
  it.each([
    { mode: "Novo orçamento", type: "set_budget", valueLabel: "Limite (R$)" },
    {
      mode: "Nova recorrência",
      type: "create_recurrence",
      valueLabel: "Valor (R$)",
    },
    {
      mode: "Novo parcelamento",
      type: "create_installment_plan",
      valueLabel: "Valor total (R$)",
    },
  ])(
    "saves $mode through the grouped fields with the correct private scope",
    async ({ mode, type, valueLabel }) => {
      const { gateway, snapshot, prepare, confirm } = setup();
      vi.mocked(gateway.loadFinance).mockResolvedValue({
        ...snapshot,
        categories: [
          {
            id: categoryId,
            name: "Categoria sintética",
            kind: "expense",
            visibility: "private",
            version: 1,
          },
        ],
      });
      fireEvent.click(screen.getByRole("button", { name: "Planejamento" }));
      await waitFor(() => expect(gateway.loadFinance).toHaveBeenCalledTimes(2));
      fireEvent.click(screen.getByRole("button", { name: mode }));
      if (type === "set_budget") {
        fireEvent.click(screen.getByRole("radio", { name: "Pessoal" }));
        fireEvent.change(screen.getByLabelText("Mês"), {
          target: { value: "2026-12" },
        });
      } else {
        fireEvent.change(screen.getByLabelText("Conta"), {
          target: { value: accountId },
        });
        fireEvent.change(screen.getByLabelText("Primeira data"), {
          target: { value: "2026-12-10" },
        });
        fireEvent.change(screen.getByLabelText("Descrição"), {
          target: { value: "Planejamento sintético" },
        });
      }
      fireEvent.change(screen.getByLabelText(valueLabel), {
        target: { value: "120.50" },
      });
      fireEvent.change(screen.getByLabelText("Categoria"), {
        target: { value: categoryId },
      });
      if (type === "create_recurrence")
        fireEvent.change(screen.getByLabelText("Frequência"), {
          target: { value: "weekly" },
        });
      if (type === "create_installment_plan")
        fireEvent.change(screen.getByLabelText("Parcelas"), {
          target: { value: "3" },
        });
      save();
      await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
      const command = prepare.mock.calls[0]![0];
      expect(command).toMatchObject({
        type,
        payload: { categoryId, visibility: "private", currencyCode: "BRL" },
      });
      expect(command.payload).toMatchObject(
        type === "set_budget"
          ? { amountMinor: 12050, month: "2026-12-01" }
          : type === "create_recurrence"
            ? {
                amountMinor: 12050,
                nextDueOn: "2026-12-10",
                frequency: "weekly",
                direction: "expense",
                accountId,
              }
            : {
                totalAmountMinor: 12050,
                installmentCount: 3,
                firstDueOn: "2026-12-10",
                accountId,
              },
      );
      expect(
        screen.queryByText("Revise antes de confirmar"),
      ).not.toBeInTheDocument();
    },
  );
  it("keeps private categories out of a shared budget and preserves recurrence settings when adding a category", async () => {
    const { gateway, snapshot, prepare } = setup();
    vi.mocked(gateway.loadFinance).mockResolvedValue({
      ...snapshot,
      categories: [
        {
          id: categoryId,
          name: "Categoria privada",
          kind: "expense",
          visibility: "private",
          version: 1,
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Planejamento" }));
    await waitFor(() => expect(gateway.loadFinance).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Novo orçamento" }));
    expect(
      screen.queryByRole("option", { name: "Categoria privada" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Nova recorrência" }));
    fireEvent.change(screen.getByLabelText("Conta"), {
      target: { value: accountId },
    });
    fireEvent.change(screen.getByLabelText("Valor (R$)"), {
      target: { value: "35.50" },
    });
    fireEvent.change(screen.getByLabelText("Primeira data"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.change(screen.getByLabelText("Frequência"), {
      target: { value: "yearly" },
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Criar categoria neste planejamento",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar ao planejamento" }),
    );
    expect(screen.getByLabelText("Frequência")).toHaveValue("yearly");
    expect(screen.getByLabelText("Primeira data")).toHaveValue("2026-12-15");
    expect(screen.getByLabelText("Valor (R$)")).toHaveValue(35.5);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("creates an account from one submission without an intermediate review", async () => {
    const { prepare, confirm } = setup();
    await accountForm();
    save();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "create_account",
      payload: { name: "Nova conta sintética" },
    });
    expect(
      screen.queryByText("Revise antes de confirmar"),
    ).not.toBeInTheDocument();
  });
  it("renames with the visible version through one save", async () => {
    const { prepare, confirm } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /^Renomear conta / }),
    );
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Outro nome sintético" },
    });
    save();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "update_account",
      payload: { accountId, expectedVersion: 3, name: "Outro nome sintético" },
    });
  });
  it("creates and selects a category without losing the entry and saves the entry separately", async () => {
    const { gateway, snapshot, prepare, confirm } = setup();
    vi.mocked(gateway.loadFinance).mockResolvedValue({
      ...snapshot,
      categories: [
        {
          id: categoryId,
          name: "Categoria sintética",
          kind: "expense",
          visibility: "private",
          version: 1,
        },
      ],
    });
    await categoryForm();
    save("Salvar categoria");
    await screen.findByText(
      "Categoria criada e selecionada. Continue o lançamento.",
    );
    expect(screen.getByLabelText("Descrição")).toHaveValue("Compra sintética");
    expect(screen.getByLabelText("Valor (R$)")).toHaveValue(23.5);
    expect(screen.getByLabelText("Data")).toHaveValue("2026-12-01");
    await waitFor(() =>
      expect(screen.getByLabelText("Categoria")).toHaveValue(categoryId),
    );
    save();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "create_category",
      payload: { kind: "expense", visibility: "private" },
    });
    expect(prepare.mock.calls[1]![0]).toMatchObject({
      type: "create_transaction",
      payload: {
        accountId,
        categoryId,
        amountMinor: 2350,
        visibility: "private",
      },
    });
  });
  it("returns from category creation without writing", async () => {
    const { prepare, confirm } = setup();
    await categoryForm();
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar ao lançamento" }),
    );
    expect(screen.getByLabelText("Descrição")).toHaveValue("Compra sintética");
    expect(prepare).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("retains the same uncertain save across hash and route changes", async () => {
    const { prepare, confirm, gateway, rerender } = setup();
    confirm.mockRejectedValueOnce(new Error("timeout"));
    await accountForm();
    save();
    await screen.findByRole("button", { name: "Verificar salvamento" });
    fireEvent(window, new HashChangeEvent("hashchange"));
    await screen.findByRole("button", { name: "Verificar salvamento" });
    rerender(<FinancePanel gateway={gateway} active={false} />);
    rerender(<FinancePanel gateway={gateway} active />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("keeps an entry draft when category saving succeeds on a hidden route", async () => {
    const { confirm, gateway, rerender } = setup();
    let resolve = () => undefined;
    confirm.mockImplementationOnce(
      (input) =>
        new Promise((done) => {
          resolve = () => {
            done({
              commandId: input.commandId,
              commandHash: input.confirmationHash,
              replayed: false,
              affectedIds: [categoryId],
            });
            return undefined;
          };
        }),
    );
    await categoryForm();
    save("Salvar categoria");
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    rerender(<FinancePanel gateway={gateway} active={false} />);
    await act(async () => resolve());
    rerender(<FinancePanel gateway={gateway} active />);
    await screen.findByRole("dialog", { name: "Novo lançamento" });
    expect(screen.getByLabelText("Descrição")).toHaveValue("Compra sintética");
    expect(screen.getByLabelText("Conta")).toHaveValue(accountId);
  });
  it("does not release a category save when its receipt belongs to another command", async () => {
    const { confirm } = setup();
    confirm.mockResolvedValueOnce({
      commandId: accountId,
      commandHash: "a".repeat(64),
      replayed: false,
      affectedIds: [categoryId],
    });
    await categoryForm();
    save("Salvar categoria");
    await screen.findByRole("button", { name: "Verificar salvamento" });
    expect(
      screen.queryByText(
        "Categoria criada e selecionada. Continue o lançamento.",
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Fechar/ })).toBeDisabled();
  });
  it("serializes rapid submissions while preparing and saving", async () => {
    const { prepare, confirm } = setup();
    let resolve: (value: unknown) => void = () => undefined;
    prepare.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await accountForm();
    const button = screen.getByRole("button", { name: "Salvar" });
    act(() => {
      button.click();
      button.click();
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    const command = prepare.mock.calls[0]![0];
    await act(async () =>
      resolve({
        commandId: command.commandId,
        proposalId: categoryId,
        commandHash: "a".repeat(64),
        review: { operation: command.type },
      }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  });
  it("does not confirm if preparation fails or returns a different command", async () => {
    const { prepare, confirm } = setup();
    prepare.mockResolvedValueOnce({
      commandId: accountId,
      review: { operation: "create_account" },
    });
    await accountForm();
    save();
    await screen.findByRole("alert");
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
  });
  it("releases a definitive conflict without replaying a changed operation", async () => {
    const { confirm, gateway } = setup();
    confirm.mockRejectedValueOnce(new GatewayError("expired", "conflict"));
    await accountForm();
    save();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(gateway.loadFinance).toHaveBeenCalledTimes(3);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
  it("retains a separate review for archive operations", async () => {
    const { prepare, confirm } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /^Arquivar conta / }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Revise antes de confirmar",
    });
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "archive_account",
    });
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar operação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  });
});
