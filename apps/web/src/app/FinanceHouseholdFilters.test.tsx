import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  FinanceHouseholdFilters,
  emptyHouseholdFilters,
} from "./FinanceHouseholdFilters.js";

describe("compact finance filters", () => {
  it("keeps draft filters unapplied when the dialog is cancelled", async () => {
    const change = vi.fn();
    render(
      <FinanceHouseholdFilters
        value={emptyHouseholdFilters}
        categories={[]}
        members={[]}
        active
        disabled={false}
        onChange={change}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    fireEvent.click(screen.getByRole("button", { name: "Compras" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Fechar filtrar lançamentos" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
  it("removes only the selected chip and preserves other filters", () => {
    const change = vi.fn(),
      value = {
        ...emptyHouseholdFilters,
        search: "Mercado",
        kind: "expense" as const,
      };
    render(
      <FinanceHouseholdFilters
        value={value}
        categories={[]}
        members={[]}
        active
        disabled={false}
        onChange={change}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Remover filtro Compras" }),
    );
    expect(change).toHaveBeenCalledWith({ ...value, kind: "all" });
    expect(
      screen.getByRole("button", { name: "Filtros (2)" }),
    ).toBeInTheDocument();
  });
  it("hides the search dialog when the financial route is inactive", () => {
    const props = {
      value: emptyHouseholdFilters,
      categories: [],
      members: [],
      disabled: false,
      onChange: vi.fn(),
    };
    const view = render(<FinanceHouseholdFilters {...props} active />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar lançamentos" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    view.rerender(<FinanceHouseholdFilters {...props} active={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(props.onChange).not.toHaveBeenCalled();
  });
});
