import type { ReactNode } from "react";
import { TaskIcon } from "./TaskIcon.js";
import { FinanceMonthPicker } from "./FinanceMonthPicker.js";
import "../task-creation.css";
import "../finance-revision.css";

export function FinanceNavigation({
  view,
  month,
  onMonth,
  onView,
  disabled,
  tools,
}: {
  view: "household" | "planning";
  month: string;
  onMonth: (month: string) => void;
  onView: (view: "household" | "planning") => void;
  disabled: boolean;
  tools?: ReactNode;
}) {
  return (
    <div className="finance-navigation glass-surface">
      <nav className="finance-kind-switch" aria-label="Seções financeiras">
        <button
          type="button"
          aria-pressed={view === "household"}
          disabled={disabled}
          onClick={() => onView("household")}
        >
          <TaskIcon name="home" /> Contas da casa
        </button>
        <button
          type="button"
          aria-pressed={view === "planning"}
          disabled={disabled}
          onClick={() => onView("planning")}
        >
          <TaskIcon name="calendar" /> Planejamento
        </button>
      </nav>
      <div className="finance-navigation-tools">
        <FinanceMonthPicker
          month={month}
          disabled={disabled}
          onChange={onMonth}
        />
        {tools}
      </div>
    </div>
  );
}
