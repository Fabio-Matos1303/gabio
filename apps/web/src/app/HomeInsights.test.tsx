import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PersonalFinanceOverview } from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import { HomeInsights } from "./HomeInsights.js";
describe("personal finance in home insights", () => {
  it("uses the authorized economic projection instead of adding shared bank movements", async () => {
    const read = vi.fn().mockResolvedValue({
      incomeMinor: "100001",
      expenseMinor: "35000",
    } as PersonalFinanceOverview);
    const legacy = vi.fn();
    const gateway = {
      listTasks: vi.fn().mockResolvedValue([]),
      readPersonalFinance: read,
      loadFinance: legacy,
    } as unknown as AppGateway;
    render(<HomeInsights gateway={gateway} />);
    await screen.findByRole("heading", { name: "Meu financeiro" });
    expect(screen.getByText("R$ 650,01")).toBeVisible();
    expect(screen.getByText("Receitas R$ 1.000,01")).toBeVisible();
    expect(screen.getByText("Despesas R$ 350,00")).toBeVisible();
    expect(read).toHaveBeenCalledTimes(6);
    expect(legacy).not.toHaveBeenCalled();
  });
  it("keeps exact money beyond the safe Number range", async () => {
    const gateway = {
      listTasks: vi.fn().mockResolvedValue([]),
      readPersonalFinance: vi.fn().mockResolvedValue({
        incomeMinor: "9007199254740993",
        expenseMinor: "9007199254740992",
      }),
    } as unknown as AppGateway;
    render(<HomeInsights gateway={gateway} />);
    expect(await screen.findByText("R$ 0,01")).toBeVisible();
  });
  it("does not publish partial finance after a failed period query", async () => {
    const read = vi.fn().mockRejectedValue(new Error("offline"));
    const gateway = {
      listTasks: vi.fn().mockResolvedValue([]),
      readPersonalFinance: read,
    } as unknown as AppGateway;
    render(<HomeInsights gateway={gateway} />);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar os indicadores da casa.",
      ),
    );
    expect(screen.queryByText("R$ 0,00")).toBeNull();
  });
  it("identifies negative net corrections instead of drawing positive expense bars", async () => {
    const gateway = {
      listTasks: vi.fn().mockResolvedValue([]),
      readPersonalFinance: vi
        .fn()
        .mockResolvedValue({ incomeMinor: "0", expenseMinor: "-5000" }),
    } as unknown as AppGateway;
    const { container } = render(<HomeInsights gateway={gateway} />);
    const adjustments = await screen.findByRole("region", {
      name: "Ajustes líquidos por estorno",
    });
    expect(
      within(adjustments).getAllByText(/despesas −R\$ 50,00/),
    ).toHaveLength(6);
    for (const bar of container.querySelectorAll(".cash-month i.expense"))
      expect(bar).toHaveAttribute("hidden");
  });
});
