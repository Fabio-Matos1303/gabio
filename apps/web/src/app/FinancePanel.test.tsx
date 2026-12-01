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
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
const accountId = "50000000-0000-4000-8000-000000000020";
function setup() {
  const prepare = vi.fn().mockImplementation(async (command) => ({
    commandId: command.commandId,
    proposalId: "50000000-0000-4000-8000-000000000001",
    commandHash: "a".repeat(64),
    summary: "Cadastro de exemplo",
    review: { operation: command.type },
  }));
  const confirm = vi.fn().mockResolvedValue({});
  const gateway = {
    loadFinance: vi.fn().mockResolvedValue({
      accounts: [
        {
          id: accountId,
          name: "Conta de exemplo",
          accountType: "checking",
          visibility: "private",
          version: 3,
        },
      ],
      categories: [],
      transactions: [],
      budgets: [],
      recurrences: [],
    }),
    prepareFinanceCommand: prepare,
    confirmFinanceCommand: confirm,
  } as unknown as AppGateway;
  const view = render(<FinancePanel gateway={gateway} />);
  return { prepare, confirm, gateway, ...view };
}
describe("financial workspace", () => {
  it("keeps navigation visible and creates accounts only after modal review and explicit confirmation", async () => {
    const { prepare, confirm } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    await screen.findByText("Conta de exemplo");
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nova conta" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova conta" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), {
      target: { value: "Conta sintética" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Revisar operação" }),
    );
    await screen.findByRole("dialog", { name: "Revise antes de confirmar" });
    expect(prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "create_account",
        payload: expect.objectContaining({ name: "Conta sintética" }),
      }),
    );
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar operação" }));
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          commandId: prepare.mock.calls[0]![0].commandId,
          proposalId: "50000000-0000-4000-8000-000000000001",
          confirmationHash: "a".repeat(64),
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
  it("opens category and planning editors from their own plus actions without submitting drafts", async () => {
    const { prepare, confirm } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    await screen.findByText("Conta de exemplo");
    fireEvent.click(screen.getByRole("button", { name: "Nova categoria" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Nova categoria",
    });
    fireEvent.change(within(dialog).getByLabelText("Nome"), {
      target: { value: "Rascunho" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Planejamento" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Nova recorrência" }),
    );
    await screen.findByRole("dialog", { name: "Nova recorrência" });
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Frequência")).toBeInTheDocument();
    expect(prepare).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("renames with the visible version and retains the same confirmation after a failed response", async () => {
    const { prepare, confirm } = setup();
    confirm.mockRejectedValueOnce(new Error("timeout"));
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    fireEvent.click(await screen.findByRole("button", { name: "Renomear" }));
    await screen.findByRole("dialog", { name: "Renomear cadastro" });
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Novo nome sintético" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar operação" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar operação" }),
    );
    const review = await screen.findByRole("dialog", {
      name: "Revise antes de confirmar",
    });
    await within(review).findByRole("alert");
    expect(prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "update_account",
        payload: { accountId, expectedVersion: 3, name: "Novo nome sintético" },
      }),
    );
    fireEvent.click(
      within(review).getByRole("button", { name: "Verificar confirmação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("retains an in-flight confirmation through route changes and retries the same command after timeout", async () => {
    const { prepare, confirm, gateway, rerender } = setup();
    let reject: (error: Error) => void = () => undefined;
    confirm.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    await screen.findByText("Conta de exemplo");
    fireEvent.click(screen.getByRole("button", { name: "Nova conta" }));
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Conta sintética" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar operação" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar operação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    fireEvent(window, new HashChangeEvent("hashchange"));
    rerender(<FinancePanel gateway={gateway} active={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => reject(new Error("timeout")));
    rerender(<FinancePanel gateway={gateway} active />);
    const review = await screen.findByRole("dialog", {
      name: "Revise antes de confirmar",
    });
    expect(
      within(review).getByRole("button", { name: "Voltar" }),
    ).toBeDisabled();
    fireEvent.click(
      within(review).getByRole("button", { name: "Verificar confirmação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("reloads and releases the editor after a definitive expired or stale confirmation", async () => {
    const { confirm, gateway } = setup();
    confirm.mockRejectedValueOnce(new GatewayError("expired", "conflict"));
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    fireEvent.click(await screen.findByRole("button", { name: "Renomear" }));
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Nome sintético" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar operação" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar operação" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "revisão venceu",
    );
    expect(gateway.loadFinance).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Renomear" }));
    await screen.findByRole("dialog", { name: "Renomear cadastro" });
    expect(screen.getByLabelText("Nome")).toHaveValue("Conta de exemplo");
  });
  it("serializes preparations before React commits a disabled state", async () => {
    const { prepare, confirm } = setup();
    let resolve: (value: unknown) => void = () => undefined;
    prepare.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cadastros" }));
    const archive = await screen.findByRole("button", { name: "Arquivar" });
    act(() => {
      archive.click();
      archive.click();
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    const command = prepare.mock.calls[0]![0];
    await act(async () =>
      resolve({
        commandId: command.commandId,
        proposalId: "50000000-0000-4000-8000-000000000001",
        commandHash: "a".repeat(64),
        summary: "Arquivamento sintético",
        review: { operation: "archive_account" },
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar operação" }),
    );
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ commandId: command.commandId }),
      ),
    );
  });
});
