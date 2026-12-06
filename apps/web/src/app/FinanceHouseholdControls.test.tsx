import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  HouseholdFinanceOverview,
  SplitPreference,
  SplitPreferenceProposal,
} from "@gabio/contracts";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { FinanceSharingPanel } from "./FinanceSharingPanel.js";
import { FinancePanel } from "./FinancePanel.js";
const a = "11000000-0000-4000-8000-000000000001",
  b = "11000000-0000-4000-8000-000000000002";
const snapshot: HouseholdFinanceOverview = {
  schemaVersion: 2,
  actorUserId: a,
  month: "2026-11",
  revision: 1,
  expenseMinor: "30000",
  ownShareMinor: "15000",
  creditMinor: "15000",
  entries: [],
  hasMore: false,
  categories: [],
  members: [
    { userId: a, displayName: "Pessoa A" },
    { userId: b, displayName: "Pessoa B" },
  ],
  snapshotToken: "a".repeat(64),
  nextCursor: null,
  filterCategories: [],
};
const preference: SplitPreference = {
  schemaVersion: 1,
  actorUserId: a,
  otherUserId: b,
  version: 0,
  splitMethod: "percentage",
  ownBasisPoints: 6001,
  applicable: true,
};
const proposal: SplitPreferenceProposal = {
  schemaVersion: 1,
  proposalId: a,
  commandId: b,
  commandHash: "b".repeat(64),
  expiresAt: "2026-12-01T00:00:00Z",
  review: {
    otherUserId: b,
    otherDisplayName: "Pessoa B",
    splitMethod: "percentage",
    ownBasisPoints: 6001,
    otherBasisPoints: 3999,
    expectedVersion: 0,
  },
};
function gateway(overrides: Partial<AppGateway> = {}) {
  return {
    prepareFinanceSharing: vi.fn(),
    confirmFinanceSharing: vi.fn(),
    readFinanceHousehold: vi.fn().mockResolvedValue(snapshot),
    readOwnSplitPreference: vi.fn().mockResolvedValue(preference),
    readFinanceSharing: vi.fn().mockResolvedValue(snapshot),
    prepareSplitPreference: vi.fn().mockImplementation(async (command) => ({
      ...proposal,
      commandId: command.commandId,
    })),
    confirmSplitPreference: vi.fn().mockResolvedValue({}),
    ...overrides,
  } as unknown as AppGateway;
}
describe("household filters and default split", () => {
  it("applies filters to requests and preserves them after details close", async () => {
    const readFinanceHousehold = vi.fn().mockResolvedValue({
      ...snapshot,
      entries: [
        {
          id: a,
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
          shares: [],
        },
      ],
    });
    render(
      <FinanceSharingPanel
        gateway={gateway({ readFinanceHousehold })}
        onLegacy={() => {}}
      />,
    );
    await screen.findByText("Lançamentos");
    fireEvent.click(screen.getByRole("button", { name: "Buscar lançamentos" }));
    fireEvent.change(screen.getByLabelText("Buscar descrição"), {
      target: { value: "Compra" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Filtros/ }));
    fireEvent.click(screen.getByRole("button", { name: "Compras" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(readFinanceHousehold).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: "Compra",
          kind: "expense",
          cursor: null,
        }),
      ),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Compra sintética/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.getByLabelText("Buscar descrição")).toHaveValue("Compra");
    expect(
      screen.getByText("Lista filtrada. Totais do mês preservados."),
    ).toBeInTheDocument();
  });
  it("uses saved percentages only for a new purchase and resets on method switch", async () => {
    render(<FinanceSharingPanel gateway={gateway()} onLegacy={() => {}} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar despesa" }),
    );
    expect(screen.getByLabelText("Divisão", { exact: true })).toHaveValue(
      "percentage",
    );
    expect(screen.getByLabelText("Pessoa A (%)")).toHaveValue("60,01");
    expect(screen.getByLabelText("Pessoa B (%)")).toHaveValue("39,99");
    fireEvent.change(screen.getByLabelText("Divisão", { exact: true }), {
      target: { value: "fixed" },
    });
    expect(screen.getByLabelText("Pessoa A (R$)")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Divisão", { exact: true }), {
      target: { value: "percentage" },
    });
    expect(screen.getByLabelText("Pessoa A (%)")).toHaveValue("50");
  });
  it("ignores an obsolete preference after a participant change", async () => {
    render(
      <FinanceSharingPanel
        gateway={gateway({
          readOwnSplitPreference: vi
            .fn()
            .mockResolvedValue({ ...preference, applicable: false }),
        })}
        onLegacy={() => {}}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Registrar despesa" }),
    );
    expect(screen.getByLabelText("Divisão", { exact: true })).toHaveValue(
      "equal",
    );
  });
  it("saves a preference directly without changing the ledger", async () => {
    const g = gateway();
    render(<FinanceSharingPanel gateway={g} onLegacy={() => {}} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mais opções de finanças" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Minha divisão padrão" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar divisão padrão" }),
    );
    await screen.findByText("Divisão padrão salva para suas próximas compras.");
    expect(g.prepareSplitPreference).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: {
          expectedVersion: 0,
          otherUserId: b,
          splitMethod: "percentage",
          ownBasisPoints: 6001,
        },
      }),
    );

    await screen.findByText("Divisão padrão salva para suas próximas compras.");
    expect(g.confirmSplitPreference).toHaveBeenCalledWith({
      commandId: vi.mocked(g.prepareSplitPreference!).mock.calls[0]![0]
        .commandId,
      proposalId: a,
      confirmationHash: "b".repeat(64),
    });
  });
  it("retries the same uncertain confirmation after hiding and returning", async () => {
    const confirmSplitPreference = vi
      .fn()
      .mockRejectedValueOnce(new Error("synthetic timeout"))
      .mockResolvedValueOnce({});
    const g = gateway({ confirmSplitPreference });
    const view = render(<FinancePanel gateway={g} active />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mais opções de finanças" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Minha divisão padrão" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar divisão padrão" }),
    );

    await screen.findByRole("button", { name: "Verificar salvamento" });
    view.rerender(<FinancePanel gateway={g} active={false} />);
    view.rerender(<FinancePanel gateway={g} active />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar salvamento" }),
    );
    await screen.findByText("Divisão padrão salva para suas próximas compras.");
    expect(confirmSplitPreference.mock.calls[0]).toEqual(
      confirmSplitPreference.mock.calls[1],
    );
    expect(g.prepareSplitPreference).toHaveBeenCalledTimes(1);
  });
  it("restarts stale cursors without mixing pages and keeps filters", async () => {
    const nextCursor = { date: "2026-11-20", id: a, token: "a".repeat(64) };
    const readFinanceHousehold = vi
      .fn()
      .mockResolvedValueOnce({ ...snapshot, hasMore: true, nextCursor })
      .mockRejectedValueOnce(new GatewayError("synthetic changed", "conflict"))
      .mockResolvedValue(snapshot);
    render(
      <FinanceSharingPanel
        gateway={gateway({ readFinanceHousehold })}
        onLegacy={() => {}}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Carregar mais" }),
    );
    await screen.findByText(
      "O histórico mudou. A lista foi atualizada, mantendo os filtros.",
    );
    expect(readFinanceHousehold.mock.calls[1]?.[0].cursor).toEqual(nextCursor);
    expect(readFinanceHousehold.mock.calls[2]?.[0].cursor).toBeNull();
  });
  it("discards reads after leaving the panel", async () => {
    let resolve!: (value: HouseholdFinanceOverview) => void;
    const readFinanceHousehold = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      )
      .mockResolvedValue(snapshot);
    const view = render(
      <FinanceSharingPanel
        gateway={gateway({ readFinanceHousehold })}
        onLegacy={() => {}}
      />,
    );
    view.unmount();
    await act(async () => resolve(snapshot));
    expect(screen.queryByText("Lançamentos")).not.toBeInTheDocument();
  });
});
