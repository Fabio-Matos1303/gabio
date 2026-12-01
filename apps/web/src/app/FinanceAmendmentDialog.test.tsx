import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  FinanceAmendmentCommand,
  FinanceCashLink,
  SharingEvent,
  SharingOverview,
} from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import {
  FinanceAmendmentDialog,
  type AmendmentRequest,
} from "./FinanceAmendmentDialog.js";
import { FinancePanel } from "./FinancePanel.js";
const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002",
  account = "33000000-0000-4000-8000-000000000001",
  eventId = "22000000-0000-4000-8000-000000000001";
const entry: SharingEvent = {
  id: eventId,
  kind: "expense",
  createdBy: a,
  payerUserId: a,
  toUserId: null,
  description: "Compra sintética",
  amountMinor: "30000",
  occurredOn: "2026-11-20",
  categoryId: null,
  categoryName: null,
  reversalOfId: null,
  reversed: false,
  shares: [
    { userId: a, amountMinor: "15000" },
    { userId: b, amountMinor: "15000" },
  ],
};
const members = [
  { userId: a, displayName: "Pessoa A" },
  { userId: b, displayName: "Pessoa B" },
];
const link: FinanceCashLink = {
  schemaVersion: 3,
  eventId,
  status: "unlinked",
  cashEntryId: null,
  accountId: null,
  accountName: null,
  accounts: [{ id: account, name: "Conta privada sintética" }],
};
const replacement: AmendmentRequest = {
  mode: "replace",
  event: entry,
  members,
  categories: [],
};
function gatewayFor(status: FinanceCashLink = link) {
  const read = vi.fn().mockResolvedValue(status),
    prepare = vi
      .fn()
      .mockImplementation(async (command: FinanceAmendmentCommand) => ({
        schemaVersion: 3,
        proposalId: crypto.randomUUID(),
        commandId: command.commandId,
        commandHash: "a".repeat(64),
        expiresAt: "2026-11-29T01:00:00Z",
        review: {
          operation: command.type,
          description: "Compra sintética corrigida",
          reason: "Correção sintética",
          amountMinor: "30000",
          originalAmountMinor:
            command.type === "replace_shared_expense" ? "30000" : null,
          occurredOn: "2026-11-20",
          accountName: "Conta privada sintética",
          originalAccountName: status.accountName,
          categoryName: null,
          direction: "expense",
          shares: [],
          creditBeforeMinor: "15000",
          creditAfterMinor: "15000",
        },
      })),
    confirm = vi.fn().mockResolvedValue({});
  const sharing: SharingOverview = {
    schemaVersion: 2,
    actorUserId: a,
    month: "2026-11",
    revision: 1,
    expenseMinor: "30000",
    ownShareMinor: "15000",
    creditMinor: "15000",
    entries: [entry],
    hasMore: false,
    categories: [],
    members,
  };
  const gateway = {
    readFinanceCashLink: read,
    prepareFinanceAmendment: prepare,
    confirmFinanceAmendment: confirm,
    readFinanceSharing: vi.fn().mockResolvedValue(sharing),
    prepareFinanceSharing: vi.fn(),
    confirmFinanceSharing: vi.fn(),
  } as unknown as AppGateway;
  return { gateway, read, prepare, confirm };
}
function setup(
  request: AmendmentRequest = { mode: "cash", eventId },
  status = link,
) {
  const mocks = gatewayFor(status),
    done = vi.fn();
  const view = render(
    <FinanceAmendmentDialog
      gateway={mocks.gateway}
      request={request}
      onClose={vi.fn()}
      onDone={done}
    />,
  );
  return { ...mocks, done, view };
}
describe("amendments and private payment reviews", () => {
  it("links only the selected own account without choosing owner or payment amount", async () => {
    const { prepare, confirm } = setup();
    fireEvent.change(await screen.findByLabelText("Minha conta privada"), {
      target: { value: account },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar conta do pagamento" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      schemaVersion: 3,
      type: "link_own_cash_payment",
      payload: { eventId, accountId: account },
    });
    expect(Object.keys(prepare.mock.calls[0]![0].payload)).toEqual([
      "eventId",
      "accountId",
    ]);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Confirmar operação" }),
    ).not.toBeInTheDocument();
  });
  it("resets participant fields when switching from values to percentages", async () => {
    const { prepare } = setup(replacement);
    await screen.findByLabelText("Valor corrigido (R$)");
    expect(screen.getByLabelText("Pessoa A (R$)")).toHaveValue("150,00");
    fireEvent.change(screen.getByLabelText("Divisão"), {
      target: { value: "percentage" },
    });
    expect(screen.getByLabelText("Pessoa A (%)")).toHaveValue("50");
    expect(screen.getByLabelText("Pessoa B (%)")).toHaveValue("50");
    fireEvent.change(screen.getByLabelText("Motivo da correção"), {
      target: { value: "Correção sintética" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar correção" }));
    await waitFor(() => expect(prepare).toHaveBeenCalled());
    expect(prepare.mock.calls[0]![0].payload.expense.members).toEqual([
      { userId: a, value: "5000" },
      { userId: b, value: "5000" },
    ]);
  });
  it("prepares replacement with exact revised amount and fixed shares", async () => {
    const { prepare } = setup(replacement);
    fireEvent.change(await screen.findByLabelText("Valor corrigido (R$)"), {
      target: { value: "400,01" },
    });
    fireEvent.change(screen.getByLabelText("Pessoa A (R$)"), {
      target: { value: "200,01" },
    });
    fireEvent.change(screen.getByLabelText("Pessoa B (R$)"), {
      target: { value: "200,00" },
    });
    fireEvent.change(screen.getByLabelText("Motivo da correção"), {
      target: { value: "Total sintético corrigido" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar correção" }));
    await waitFor(() => expect(prepare).toHaveBeenCalled());
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "replace_shared_expense",
      payload: {
        eventId,
        paymentAccountId: null,
        expense: {
          amountMinor: "40001",
          splitMethod: "fixed",
          members: [
            { userId: a, value: "20001" },
            { userId: b, value: "20000" },
          ],
        },
      },
    });
  });
  it("reconciles only the cash entry resolved for the actor", async () => {
    const cashEntryId = crypto.randomUUID();
    const { prepare } = setup(
      { mode: "cash", eventId },
      {
        ...link,
        status: "reconcile",
        cashEntryId,
        accountId: account,
        accountName: "Conta privada sintética",
      },
    );
    fireEvent.change(await screen.findByLabelText("Motivo da conciliação"), {
      target: { value: "Devolução sintética" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Revisar conciliação" }),
    );
    await waitFor(() => expect(prepare).toHaveBeenCalled());
    expect(prepare.mock.calls[0]![0]).toMatchObject({
      type: "reconcile_own_cash_payment",
      payload: { cashEntryId, reason: "Devolução sintética" },
    });
  });
  it("does not offer duplicate link on already linked payments", async () => {
    const { prepare } = setup(
      { mode: "cash", eventId },
      {
        ...link,
        status: "linked",
        cashEntryId: crypto.randomUUID(),
        accountId: account,
        accountName: "Conta privada sintética",
      },
    );
    await screen.findByText(
      "Pagamento já registrado na sua conta Conta privada sintética.",
    );
    expect(
      screen.queryByRole("button", { name: "Salvar conta do pagamento" }),
    ).toBeNull();
    expect(prepare).not.toHaveBeenCalled();
  });
  it("keeps v3 confirmation across route changes after a timeout without preparing another operation", async () => {
    const { gateway, prepare, confirm } = gatewayFor();
    let reject: (error: Error) => void = () => undefined;
    confirm.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const { rerender, container } = render(
      <FinancePanel gateway={gateway} active={true} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Compra sintética/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Corrigir compra" }));
    fireEvent.change(await screen.findByLabelText("Motivo da correção"), {
      target: { value: "Correção sintética" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revisar correção" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirmar operação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    rerender(<FinancePanel gateway={gateway} active={false} />);
    expect(container.querySelector("dialog[open]")).toBeNull();
    await act(async () => reject(new Error("timeout while hidden")));
    rerender(<FinancePanel gateway={gateway} active={true} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar confirmação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0]).toEqual(confirm.mock.calls[1]);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});
