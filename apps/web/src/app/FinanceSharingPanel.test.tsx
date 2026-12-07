import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  SharingCommand,
  SharingOverview,
  SharingProposal,
} from "@gabio/contracts";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { FinanceSharingPanel } from "./FinanceSharingPanel.js";
import { FinancePanel } from "./FinancePanel.js";

const a = "11000000-0000-4000-8000-000000000001";
const b = "11000000-0000-4000-8000-000000000002";
const snapshot: SharingOverview = {
  schemaVersion: 2,
  actorUserId: a,
  month: "2026-11",
  revision: 1,
  expenseMinor: "30000",
  ownShareMinor: "15000",
  creditMinor: "15000",
  hasMore: false,
  categories: [{ id: "33000000-0000-4000-8000-000000000001", name: "Mercado" }],
  members: [
    { userId: a, displayName: "Pessoa A" },
    { userId: b, displayName: "Pessoa B" },
  ],
  entries: [],
};
const review: SharingProposal = {
  schemaVersion: 2,
  proposalId: "44000000-0000-4000-8000-000000000001",
  commandId: "55000000-0000-4000-8000-000000000001",
  commandHash: "a".repeat(64),
  expiresAt: "2026-11-28T23:59:00Z",
  review: {
    operation: "create_shared_expense",
    description: "Compra sintética",
    amountMinor: "30000",
    occurredOn: "2026-11-20",
    shares: [
      { userId: a, amountMinor: "15000" },
      { userId: b, amountMinor: "15000" },
    ],
    creditBeforeMinor: "15000",
    creditAfterMinor: "30000",
    categoryName: "Mercado",
    toUserId: null,
  },
};
function setup(initial = snapshot) {
  const read = vi.fn().mockResolvedValue(initial);
  const prepare = vi
    .fn()
    .mockImplementation(async (command: SharingCommand) => ({
      ...review,
      commandId: command.commandId,
      review: { ...review.review, operation: command.type },
    }));
  const confirm = vi.fn().mockResolvedValue({});
  const gateway = {
    readFinanceSharing: read,
    prepareFinanceSharing: prepare,
    confirmFinanceSharing: confirm,
  } as unknown as AppGateway;
  return { read, prepare, confirm, gateway };
}
async function openExpense() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Registrar despesa" }),
  );
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Compra sintética" },
  });
  fireEvent.change(screen.getByLabelText("Valor (R$)"), {
    target: { value: "300,00" },
  });
  fireEvent.change(screen.getByLabelText("Data"), {
    target: { value: "2026-11-20" },
  });
  fireEvent.change(screen.getByLabelText("Categoria"), {
    target: { value: snapshot.categories[0]!.id },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await waitFor(() =>
    expect(screen.queryByLabelText("Descrição")).not.toBeInTheDocument(),
  );
}
describe("finance sharing user flows", () => {
  it("retains an uncertain confirmation across route changes and verifies the same operation", async () => {
    const { gateway, prepare, confirm } = setup();
    let reject: (error: Error) => void = () => undefined;
    confirm.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const { rerender, container } = render(
      <FinancePanel gateway={gateway} active={true} />,
    );
    await openExpense();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    rerender(<FinancePanel gateway={gateway} active={false} />);
    expect(container.querySelector("dialog")).not.toHaveAttribute("open");
    await act(async () => reject(new Error("timeout while hidden")));
    rerender(<FinancePanel gateway={gateway} active={true} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("unmounts finance dialogs when hidden and reloads when revisiting the module", async () => {
    const { gateway, read } = setup();
    const { rerender } = render(
      <FinancePanel gateway={gateway} active={true} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar despesa" }),
    );
    expect(screen.getByRole("dialog")).toBeVisible();
    rerender(<FinancePanel gateway={gateway} active={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<FinancePanel gateway={gateway} active={true} />);
    await screen.findByRole("button", { name: "Registrar despesa" });
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("separates house cost and individual share", async () => {
    const { gateway } = setup();
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    await screen.findByRole("heading", { name: "Despesas da casa no mês" });
    fireEvent.click(
      screen.getByRole("button", { name: "Mais opções de finanças" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Minha participação" }));
    expect(
      screen.getByRole("heading", { name: "Minha participação no mês" }),
    ).toBeVisible();
    expect(screen.getByText("Você tem a receber.")).toBeVisible();
  });
  it("does not present zero as confirmed data when loading fails", async () => {
    const { gateway, read } = setup();
    read.mockRejectedValueOnce(new Error("offline"));
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    expect(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    ).toBeVisible();
    expect(screen.queryByText("R$ 0,00")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("heading", { name: "Despesas da casa no mês" });
  });
  it("saves strict inputs and category with one submission", async () => {
    const { gateway, prepare, confirm } = setup();
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    await openExpense();
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      schemaVersion: 2,
      type: "create_shared_expense",
      payload: {
        amountMinor: "30000",
        splitMethod: "equal",
        categoryId: snapshot.categories[0]!.id,
      },
    });
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByRole("button", { name: "Confirmar operação" }),
    ).not.toBeInTheDocument();
  });
  it("retries the same confirmation after a timeout and prevents a second command", async () => {
    const { gateway, prepare, confirm } = setup();
    confirm.mockRejectedValueOnce(new Error("network timeout"));
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    await openExpense();
    const retry = await screen.findByRole("button", {
      name: "Verificar salvamento",
    });
    expect(screen.getByRole("button", { name: "Fechar" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Voltar" }),
    ).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
  it("requires a new review after an authoritative conflict", async () => {
    const { gateway, confirm, read } = setup();
    confirm.mockRejectedValueOnce(new GatewayError("stale", "conflict"));
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    await openExpense();
    await screen.findByText(
      "Os dados mudaram ou a revisão venceu. Abra a operação e revise novamente.",
    );
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("records a partial settlement without another person's account", async () => {
    const { gateway, prepare } = setup({ ...snapshot, creditMinor: "-11000" });
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver acerto" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar meu pagamento" }),
    );
    fireEvent.change(screen.getByLabelText("Valor (R$)"), {
      target: { value: "60,00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(prepare).toHaveBeenCalled());
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "create_settlement",
      payload: { toUserId: b, amountMinor: "6000" },
    });
    expect(screen.queryByLabelText("Conta")).toBeNull();
  });
  it("discards late responses from a previous month", async () => {
    const { gateway, read } = setup();
    let deliver: (value: SharingOverview) => void = () => undefined;
    read.mockReturnValueOnce(
      new Promise<SharingOverview>((resolve) => {
        deliver = resolve;
      }),
    );
    render(<FinanceSharingPanel gateway={gateway} onLegacy={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Selecionar mês:/ }));
    fireEvent.change(screen.getByLabelText("Ano"), {
      target: { value: "2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "outubro de 2026" }));
    await screen.findByText("Você tem a receber.");
    await act(async () => deliver({ ...snapshot, creditMinor: "999999" }));
    expect(screen.queryByText("R$ 9.999,99")).toBeNull();
  });
});
