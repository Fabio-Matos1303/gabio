import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  "node:crypto",
);
import type {
  FinanceCommandProposal,
  FinanceGatewayCommand,
} from "@gabio/contracts";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { FinancePanel } from "./FinancePanel.js";
import { downloadFinanceExport } from "../lib/finance-export.js";
vi.mock("../lib/finance-export.js", () => ({ downloadFinanceExport: vi.fn() }));
const accountId = "50000000-0000-4000-8000-000000000001";
const csv =
  "referencia;descricao;tipo;valor;data;categoria\nr-1;Primeira despesa sintética;despesa;23,50;01/12/2026;\nr-2;Segunda despesa sintética;despesa;10,00;02/12/2026;";
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.mocked(downloadFinanceExport).mockClear();
});
afterEach(() => vi.unstubAllGlobals());
function setup(withEntry = false) {
  const proposals = new Map<string, FinanceCommandProposal>(),
    confirmed = new Set<string>(),
    canonical = new Map<string, string>();
  const prepare = vi
    .fn()
    .mockImplementation(async (command: FinanceGatewayCommand) => {
      if (command.type !== "create_transaction") throw new Error("unexpected");
      const content = JSON.stringify(command.payload),
        previous = canonical.get(command.commandId);
      if (previous && previous !== content) throw new GatewayError();
      canonical.set(command.commandId, content);
      const proposal: FinanceCommandProposal = {
        proposalId: crypto.randomUUID(),
        commandId: command.commandId,
        commandHash: "a".repeat(64),
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        summary: "Importação sintética",
        review: {
          operation: "create_transaction",
          description: command.payload.description,
          accountName: "Conta sintética",
          targetId: accountId,
          amountMinor: String(command.payload.amountMinor),
          direction: command.payload.direction,
          date: command.payload.occurredOn,
          visibility: command.payload.visibility,
        },
      };
      proposals.set(proposal.proposalId, proposal);
      return proposal;
    });
  const receipt = (input: { commandId: string; proposalId: string }) => {
    const proposal = proposals.get(input.proposalId)!;
    const replayed = confirmed.has(input.commandId);
    confirmed.add(input.commandId);
    return {
      commandId: input.commandId,
      commandHash: proposal.commandHash,
      replayed,
      affectedIds: [input.commandId],
    };
  };
  const confirm = vi.fn().mockImplementation(async (input) => receipt(input));
  const gateway = {
    loadFinance: vi.fn().mockResolvedValue({
      accounts: [
        {
          id: accountId,
          name: "Conta sintética",
          accountType: "checking",
          currencyCode: "BRL",
          visibility: "private",
          version: 1,
        },
      ],
      categories: [],
      transactions: withEntry
        ? [
            {
              id: "60000000-0000-4000-8000-000000000001",
              accountId,
              categoryId: null,
              direction: "expense",
              amountMinor: "2350",
              currencyCode: "BRL",
              description: "Despesa sintética",
              occurredOn: "2026-12-01",
              visibility: "private",
              status: "posted",
              reversalOfId: null,
            },
          ]
        : [],
      budgets: [],
      recurrences: [],
    }),
    prepareFinanceCommand: prepare,
    confirmFinanceCommand: confirm,
  } as unknown as AppGateway;
  const view = render(<FinancePanel gateway={gateway} />);
  return { gateway, prepare, confirm, confirmed, receipt, proposals, ...view };
}
async function openImport(text = csv) {
  const nav = screen.getByRole("navigation", { name: "Seções financeiras" });
  if (
    !within(nav)
      .getByRole("button", { name: "Lançamentos" })
      .getAttribute("aria-pressed")
      ?.includes("true")
  )
    fireEvent.click(within(nav).getByRole("button", { name: "Lançamentos" }));
  const trigger = await screen.findByRole("button", {
    name: "Importar lançamentos",
  });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  await screen.findByRole("dialog", {
    name: "Importar lançamentos",
  });
  fireEvent.change(screen.getByLabelText("Conta da importação"), {
    target: { value: accountId },
  });
  const file = new File([text], "modelo-sintetico.csv", { type: "text/csv" });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => new TextEncoder().encode(text).buffer,
  });
  fireEvent.change(screen.getByLabelText("Arquivo CSV"), {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Revisar importação" }),
    ).toBeEnabled(),
  );
}
async function review() {
  fireEvent.click(screen.getByRole("button", { name: "Revisar importação" }));
  await screen.findByRole("dialog", {
    name: "Revise a importação",
  });
}
function consent() {
  fireEvent.click(
    screen.getByLabelText("Revisei os lançamentos e confirmo a importação."),
  );
}
async function finish() {
  consent();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar importação" }));
  await screen.findByRole("dialog", {
    name: "Resultado da importação",
  });
}
describe("reviewed CSV import", () => {
  it("prepares every row before explicit consent and replays the same file without new records", async () => {
    const { prepare, confirm, confirmed } = setup();
    await openImport();
    expect(prepare).not.toHaveBeenCalled();
    await review();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(confirm).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toBeDisabled();
    await finish();
    expect(confirmed.size).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await openImport();
    await review();
    await finish();
    expect(confirmed.size).toBe(2);
    expect(prepare.mock.calls[0]![0].commandId).toBe(
      prepare.mock.calls[2]![0].commandId,
    );
    expect(await screen.findByText(/2 já estava/)).toBeInTheDocument();
  });
  it("preserves a partial timeout through hashchange and route hiding, then retries only the same remaining confirmation", async () => {
    const { gateway, prepare, confirm, receipt, rerender } = setup();
    let reject: (e: Error) => void = () => undefined;
    confirm
      .mockImplementationOnce(async (input) => receipt(input))
      .mockImplementationOnce(
        () =>
          new Promise((_, fail) => {
            reject = fail;
          }),
      );
    await openImport();
    await review();
    consent();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(
      screen.getByRole("navigation", { name: "Seções financeiras" }),
    ).toBeInTheDocument();
    for (const btn of within(
      screen.getByRole("navigation", { name: "Seções financeiras" }),
    ).getAllByRole("button"))
      expect(btn).toBeDisabled();
    fireEvent(window, new HashChangeEvent("hashchange"));
    rerender(<FinancePanel gateway={gateway} active={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => reject(new Error("timeout")));
    rerender(<FinancePanel gateway={gateway} active />);
    const retry = await screen.findByRole("button", {
      name: "Verificar importação",
    });
    fireEvent.click(retry);
    await screen.findByRole("dialog", {
      name: "Resultado da importação",
    });
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(confirm.mock.calls[1]).toEqual(confirm.mock.calls[2]);
    expect(prepare).toHaveBeenCalledTimes(2);
  });
  it("keeps an uncertain dialog visible even when a hash event leaves the finance route active", async () => {
    const { confirm } = setup();
    confirm.mockRejectedValueOnce(new Error("timeout"));
    await openImport(csv.split("\n").slice(0, 2).join("\n"));
    await review();
    consent();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await screen.findByRole("button", {
      name: "Verificar importação",
    });
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(
      await screen.findByRole("dialog", {
        name: "Revise a importação",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });
  it("does not advance after a mismatched receipt", async () => {
    const { confirm } = setup();
    confirm.mockResolvedValueOnce({
      commandId: crypto.randomUUID(),
      commandHash: "a".repeat(64),
      replayed: false,
      affectedIds: [crypto.randomUUID()],
    });
    await openImport();
    await review();
    consent();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await screen.findByRole("button", {
      name: "Verificar importação",
    });
    expect(confirm).toHaveBeenCalledTimes(1);
  });
  it("re-reviews only the unconfirmed rows after a definitive conflict", async () => {
    const { prepare, confirm, receipt } = setup();
    confirm
      .mockImplementationOnce(async (input) => receipt(input))
      .mockRejectedValueOnce(new GatewayError("expired", "conflict"));
    await openImport();
    await review();
    consent();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await screen.findByRole("button", {
      name: "Revisar importação",
    });
    await review();
    expect(prepare).toHaveBeenCalledTimes(3);
    await finish();
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(confirm.mock.calls[1]![0].commandId).toBe(
      confirm.mock.calls[2]![0].commandId,
    );
    expect(confirm.mock.calls[1]![0].proposalId).not.toBe(
      confirm.mock.calls[2]![0].proposalId,
    );
  });
  it("rejects a proposal that does not match the file before any confirmation", async () => {
    const { prepare, confirm } = setup();
    const original = prepare.getMockImplementation()!;
    prepare.mockImplementationOnce(async (command) => ({
      ...(await original(command)),
      commandId: crypto.randomUUID(),
    }));
    await openImport();
    fireEvent.click(screen.getByRole("button", { name: "Revisar importação" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "não corresponde",
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", {
        name: "Confirmar importação",
      }),
    ).not.toBeInTheDocument();
  });
  it("requires an explicit format choice from the single export icon", async () => {
    setup(true);
    fireEvent.click(
      screen
        .getByRole("navigation", { name: "Seções financeiras" })
        .querySelector('button[aria-pressed="false"]')!,
    );
    const trigger = await screen.findByRole("button", {
      name: "Exportar lançamentos",
    });
    await waitFor(() => expect(trigger).toBeEnabled());
    expect(
      screen.queryByRole("button", { name: "Exportar CSV" }),
    ).not.toBeInTheDocument();
    expect(downloadFinanceExport).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(
      await screen.findByRole("button", { name: "Exportar CSV" }),
    );
    expect(downloadFinanceExport).toHaveBeenCalledTimes(1);
    expect(downloadFinanceExport).toHaveBeenCalledWith(
      "csv",
      expect.arrayContaining([
        expect.objectContaining({ visibility: "private", amountMinor: 2350n }),
      ]),
    );
  });
  it("does not confirm expired reviews or queue writes while offline", async () => {
    const { confirm } = setup();
    await openImport();
    await review();
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 601000);
    consent();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "revisão venceu",
    );
    expect(confirm).not.toHaveBeenCalled();
    clock.mockRestore();
    await review();
    consent();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Conecte-se");
    expect(confirm).not.toHaveBeenCalled();
    online.mockRestore();
  });
  it("serializes rapid confirm clicks before React disables the button", async () => {
    const { confirm, confirmed } = setup();
    await openImport();
    await review();
    consent();
    const button = screen.getByRole("button", { name: "Confirmar importação" });
    act(() => {
      button.click();
      button.click();
    });
    await screen.findByRole("dialog", { name: "Resultado da importação" });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirmed.size).toBe(2);
  });
});
