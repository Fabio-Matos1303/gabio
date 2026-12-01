import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FinanceCashOverview } from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import { FinanceCashPanel } from "./FinanceCashPanel.js";
const id = "11000000-0000-4000-8000-000000000001";
const snapshot: FinanceCashOverview = {
  schemaVersion: 3,
  actorUserId: id,
  month: "2026-11",
  snapshotToken: "a".repeat(64),
  incomeMinor: "100000",
  expenseMinor: "8000",
  netMinor: "92000",
  entries: [
    {
      id: "22000000-0000-4000-8000-000000000001",
      source: "payment",
      accountName: "Minha conta sintética",
      direction: "expense",
      amountMinor: "8000",
      occurredOn: "2026-11-20",
      description: "Pagamento sintético",
      originEventId: "33000000-0000-4000-8000-000000000001",
      reversalOfId: null,
      canReconcile: false,
    },
  ],
  hasMore: false,
};
describe("own account cash movements", () => {
  it("identifies registered cash separately from economic expense and bank balance", async () => {
    const gateway = {
      readFinanceCash: vi.fn().mockResolvedValue(snapshot),
    } as unknown as AppGateway;
    render(
      <FinanceCashPanel gateway={gateway} month="2026-11" onBack={vi.fn()} />,
    );
    expect(await screen.findByText("R$ 920,00")).toBeVisible();
    expect(
      screen.getByText("Minha conta sintética", { exact: false }),
    ).toBeVisible();
    expect(
      screen.getByText(/Não é saldo bancário nem despesa econômica/),
    ).toBeVisible();
  });
  it("does not show a zero cash flow after a failed read", async () => {
    const gateway = {
      readFinanceCash: vi.fn().mockRejectedValue(new Error("offline")),
    } as unknown as AppGateway;
    render(
      <FinanceCashPanel gateway={gateway} month="2026-11" onBack={vi.fn()} />,
    );
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("R$ 0,00")).toBeNull();
  });
  it("restarts pagination after the authorized snapshot changes", async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ...snapshot, hasMore: true })
      .mockResolvedValueOnce({
        ...snapshot,
        snapshotToken: "b".repeat(64),
        entries: [],
      })
      .mockResolvedValue(snapshot);
    render(
      <FinanceCashPanel
        gateway={{ readFinanceCash: read } as unknown as AppGateway}
        month="2026-11"
        onBack={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Carregar mais" }),
    );
    await screen.findByText("Os movimentos mudaram. A lista foi atualizada.");
    expect(read).toHaveBeenCalledTimes(3);
  });
  it("only offers reconciliation on an eligible own movement", async () => {
    const readLink = vi.fn().mockResolvedValue({
      schemaVersion: 3,
      eventId: snapshot.entries[0]!.originEventId,
      status: "reconcile",
      cashEntryId: snapshot.entries[0]!.id,
      accountId: id,
      accountName: "Minha conta sintética",
      accounts: [],
    });
    const gateway = {
      readFinanceCash: vi.fn().mockResolvedValue({
        ...snapshot,
        entries: [{ ...snapshot.entries[0]!, canReconcile: true }],
      }),
      readFinanceCashLink: readLink,
    } as unknown as AppGateway;
    render(
      <FinanceCashPanel gateway={gateway} month="2026-11" onBack={vi.fn()} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Conciliar meu acerto" }),
    );
    await waitFor(() =>
      expect(readLink).toHaveBeenCalledWith(snapshot.entries[0]!.originEventId),
    );
    await screen.findByRole("button", { name: "Revisar conciliação" });
  });
});
