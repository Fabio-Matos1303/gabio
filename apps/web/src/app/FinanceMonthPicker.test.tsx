import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FinanceMonthPicker } from "./FinanceMonthPicker.js";

describe("finance month navigation", () => {
  it("moves across the year boundary and selects a distant month directly", async () => {
    const onChange = vi.fn();
    render(
      <FinanceMonthPicker
        month="2026-12"
        disabled={false}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01");
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11");
    fireEvent.click(
      screen.getByRole("button", { name: "Selecionar mês: dezembro de 2026" }),
    );
    expect(
      screen.getByRole("button", { name: "dezembro de 2026" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("Ano"), {
      target: { value: "2029" },
    });
    fireEvent.click(screen.getByRole("button", { name: "março de 2029" }));
    expect(onChange).toHaveBeenLastCalledWith("2029-03");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("does not change the period when browsing years and cancelling", async () => {
    const onChange = vi.fn();
    render(
      <FinanceMonthPicker
        month="2026-12"
        disabled={false}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Selecionar mês:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Próximo ano" }));
    expect(screen.getByLabelText("Ano")).toHaveValue(2027);
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { bubbles: true, cancelable: true }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });
  it("validates year limits and closes when financial navigation becomes blocked", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FinanceMonthPicker
        month="2000-01"
        disabled={false}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("button", { name: "Mês anterior" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Selecionar mês:/ }));
    expect(screen.getByRole("button", { name: "Ano anterior" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Ano"), {
      target: { value: "2101" },
    });
    expect(screen.getByRole("alert")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "janeiro de 2101" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "janeiro de 2101" }));
    expect(onChange).not.toHaveBeenCalled();
    rerender(
      <FinanceMonthPicker month="2100-12" disabled onChange={onChange} />,
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Selecionar mês:/ }),
    ).toBeDisabled();
  });
});
