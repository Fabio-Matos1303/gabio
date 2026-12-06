import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PlanningOverview } from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import { FinanceUpcomingPlans } from "./FinanceUpcomingPlans.js";

const id = "11000000-0000-4000-8000-000000000001";
function overview(month: string): PlanningOverview {
  return {
    schemaVersion: 1,
    month,
    budgetMinor: null,
    budgetVersion: 0,
    realizedMinor: "0",
    plannedMinor: "12345",
    members: [],
    categories: [],
    items: [
      {
        planId: id,
        version: 1,
        description: "Conta sintética futura",
        amountMinor: "12345",
        dueOn: `${month}-05`,
        cadence: "monthly",
        installment: null,
        count: 1,
        categoryId: null,
        eventId: null,
      },
    ],
  };
}
function setup(
  read: (query: { month: string }) => Promise<PlanningOverview>,
  month = "2026-12",
  disabled = false,
) {
  const gateway = { readFinancePlanning: vi.fn(read) } as unknown as AppGateway;
  const onMonth = vi.fn();
  const props = { gateway, month, disabled, onMonth };
  return {
    ...render(<FinanceUpcomingPlans {...props} />),
    props,
    gateway,
    onMonth,
  };
}
describe("future household forecasts", () => {
  it("shows next-year bills without switching the current month, omits paid occurrences and preserves installment cents", async () => {
    const { gateway, onMonth } = setup(async ({ month }) => {
      const data = overview(month);
      data.items.push({
        ...data.items[0]!,
        planId: "11000000-0000-4000-8000-000000000002",
        description: "Já paga",
        amountMinor: "99999",
        eventId: id,
      });
      if (month === "2027-02")
        data.items[0] = {
          ...data.items[0]!,
          cadence: "installments",
          installment: 2,
          count: 3,
          amountMinor: "3334",
        };
      return data;
    });
    const january = await screen.findByRole("region", {
      name: "janeiro de 2027",
    });
    expect(within(january).getByText("Conta sintética futura")).toBeVisible();
    expect(within(january).getByText(/05\/01\/2027/)).toBeVisible();
    expect(within(january).getAllByText("R$ 123,45")).toHaveLength(2);
    expect(screen.queryByText("Já paga")).toBeNull();
    const february = screen.getByRole("region", { name: "fevereiro de 2027" });
    expect(within(february).getByText(/Parcela 2\/3/)).toBeVisible();
    expect(within(february).getAllByText("R$ 33,34")).toHaveLength(2);
    expect(gateway.readFinancePlanning).toHaveBeenCalledTimes(3);
    fireEvent.click(
      within(january).getByRole("button", { name: "Ver janeiro de 2027" }),
    );
    expect(onMonth).toHaveBeenCalledWith("2027-01");
  });
  it("distinguishes failed or mismatched months from an empty forecast and allows retry", async () => {
    let fail = true;
    setup(async ({ month }) => {
      if (fail && month === "2027-01") throw new Error("synthetic outage");
      if (fail && month === "2027-02") return overview("2026-12");
      return { ...overview(month), items: [], plannedMinor: "0" };
    });
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(
      screen.getAllByText("Não foi possível carregar as previsões deste mês."),
    ).toHaveLength(2);
    expect(
      screen.getAllByText("Nenhuma conta pendente prevista."),
    ).toHaveLength(1);
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findAllByText("Nenhuma conta pendente prevista.");
    expect(
      screen.getAllByText("Nenhuma conta pendente prevista."),
    ).toHaveLength(3);
  });
  it("discards a previous session's delayed response and blocks navigation while a form is open", async () => {
    let resolve!: (data: PlanningOverview) => void;
    const pending = new Promise<PlanningOverview>((done) => {
      resolve = done;
    });
    const { rerender, props, onMonth } = setup(() => pending);
    const nextGateway = {
      readFinancePlanning: vi.fn(async ({ month }: { month: string }) => ({
        ...overview(month),
        items: [],
        plannedMinor: "0",
      })),
    } as unknown as AppGateway;
    rerender(
      <FinanceUpcomingPlans {...props} gateway={nextGateway} disabled />,
    );
    await screen.findAllByText("Nenhuma conta pendente prevista.");
    await act(async () => resolve(overview("2027-01")));
    expect(screen.queryByText("Conta sintética futura")).toBeNull();
    const button = screen.getByRole("button", { name: "Ver janeiro de 2027" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onMonth).not.toHaveBeenCalled();
  });
  it("does not request months beyond the supported date range", async () => {
    const { gateway } = setup(async ({ month }) => overview(month), "2100-12");
    await screen.findByText(
      "O planejamento está disponível até dezembro de 2100.",
    );
    expect(gateway.readFinancePlanning).not.toHaveBeenCalled();
  });
});
