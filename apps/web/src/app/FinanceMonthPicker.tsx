import { useEffect, useState } from "react";
import { monthKeyInHouseholdTimezone } from "../lib/finance-format.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import { TaskIcon } from "./TaskIcon.js";

const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, index, 1)),
  ),
);
const validMonth = (value: string) =>
  /^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(value);
function shiftedMonth(value: string, offset: number) {
  if (!validMonth(value)) return null;
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1 + offset, 1));
  const result = date.toISOString().slice(0, 7);
  return validMonth(result) ? result : null;
}

export function FinanceMonthPicker({
  month,
  disabled,
  onChange,
}: {
  month: string;
  disabled: boolean;
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(month.slice(0, 4));
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  const previous = shiftedMonth(month, -1),
    next = shiftedMonth(month, 1);
  const yearValid = /^(20[0-9]{2}|2100)$/.test(year);
  const label = validMonth(month)
    ? `${months[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`
    : "Selecionar mês";
  function choose(value: string) {
    if (disabled || !validMonth(value)) return;
    setOpen(false);
    if (value !== month) onChange(value);
  }
  return (
    <>
      <div
        className="finance-month-control"
        role="group"
        aria-label="Período financeiro"
      >
        <button
          type="button"
          className="finance-month-step"
          aria-label="Mês anterior"
          disabled={disabled || !previous}
          onClick={() => previous && choose(previous)}
        >
          <TaskIcon name="chevronLeft" />
        </button>
        <button
          type="button"
          className="finance-month-trigger"
          aria-label={`Selecionar mês: ${label}`}
          aria-haspopup="dialog"
          aria-expanded={open && !disabled}
          disabled={disabled}
          onClick={() => {
            setYear(month.slice(0, 4));
            setOpen(true);
          }}
        >
          <TaskIcon name="calendar" />
          <span className="finance-month-label-full">{label}</span>
          <span className="finance-month-label-short" aria-hidden="true">
            {months[Number(month.slice(5)) - 1]?.slice(0, 3)}.{" "}
            {month.slice(0, 4)}
          </span>
          <TaskIcon name="chevronDown" />
        </button>
        <button
          type="button"
          className="finance-month-step"
          aria-label="Próximo mês"
          disabled={disabled || !next}
          onClick={() => next && choose(next)}
        >
          <TaskIcon name="chevronRight" />
        </button>
      </div>
      {open && !disabled && (
        <TaskCardDialog
          open
          title="Selecionar mês"
          onClose={() => setOpen(false)}
          className="finance-operation-dialog finance-month-dialog"
          closeLabel="Fechar seleção de mês"
        >
          <div className="finance-dialog-body">
            <div className="finance-year-control">
              <button
                type="button"
                className="finance-month-step"
                aria-label="Ano anterior"
                disabled={!yearValid || Number(year) <= 2000}
                onClick={() => setYear(String(Number(year) - 1))}
              >
                <TaskIcon name="chevronLeft" />
              </button>
              <label>
                <span className="sr-only">Ano</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="2000"
                  max="2100"
                  value={year}
                  aria-invalid={!yearValid}
                  onChange={(event) => setYear(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="finance-month-step"
                aria-label="Próximo ano"
                disabled={!yearValid || Number(year) >= 2100}
                onClick={() => setYear(String(Number(year) + 1))}
              >
                <TaskIcon name="chevronRight" />
              </button>
            </div>
            {!yearValid && (
              <p role="alert">Escolha um ano entre 2000 e 2100.</p>
            )}
            <div
              className="finance-month-grid"
              role="group"
              aria-label="Meses do ano"
            >
              {months.map((name, index) => {
                const value = `${year}-${String(index + 1).padStart(2, "0")}`;
                return (
                  <button
                    key={index}
                    type="button"
                    aria-label={`${name} de ${year}`}
                    aria-pressed={value === month}
                    disabled={!yearValid}
                    onClick={() => choose(value)}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            <div className="sharing-actions">
              <button
                type="button"
                className="finance-text-action"
                onClick={() => choose(monthKeyInHouseholdTimezone(new Date()))}
              >
                Este mês
              </button>
            </div>
          </div>
        </TaskCardDialog>
      )}
    </>
  );
}
