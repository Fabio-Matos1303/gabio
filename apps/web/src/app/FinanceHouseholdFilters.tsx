import { useState } from "react";
import type { HouseholdFinanceQuery } from "@gabio/contracts";
import { TaskIcon } from "./TaskIcon.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import "../task-creation.css";

export type FinanceHouseholdFiltersValue = Omit<
  HouseholdFinanceQuery,
  "month" | "cursor"
>;
export const emptyHouseholdFilters: FinanceHouseholdFiltersValue = {
  kind: "all",
  categoryId: null,
  payerUserId: null,
  status: "all",
  search: "",
};
export function FinanceHouseholdFilters({
  value,
  categories,
  members,
  disabled,
  active,
  onChange,
}: {
  value: FinanceHouseholdFiltersValue;
  categories: Array<{ id: string; name: string }>;
  members: Array<{ userId: string; displayName: string }>;
  disabled: boolean;
  active: boolean;
  onChange: (value: FinanceHouseholdFiltersValue) => void;
}) {
  const [open, setOpen] = useState<"search" | "filters" | null>(null);
  const [draft, setDraft] = useState(value);
  const chips: Array<{
    key: keyof FinanceHouseholdFiltersValue;
    label: string;
  }> = [];
  if (value.search)
    chips.push({ key: "search", label: `Busca: ${value.search}` });
  if (value.kind !== "all")
    chips.push({
      key: "kind",
      label: value.kind === "expense" ? "Compras" : "Acertos",
    });
  if (value.categoryId)
    chips.push({
      key: "categoryId",
      label:
        categories.find((c) => c.id === value.categoryId)?.name ??
        "Categoria selecionada",
    });
  if (value.payerUserId)
    chips.push({
      key: "payerUserId",
      label:
        members.find((m) => m.userId === value.payerUserId)?.displayName ??
        "Pagador selecionado",
    });
  if (value.status !== "all")
    chips.push({
      key: "status",
      label:
        value.status === "active" ? "Sem estorno" : "Com estorno e ajustes",
    });
  function show(mode: "search" | "filters") {
    setDraft({ ...value });
    setOpen(mode);
  }
  return (
    <div className="finance-list-tools">
      <div className="finance-list-toolbar">
        <span className="finance-list-scope">
          Totais: mês inteiro · Acerto: acumulado
        </span>
        <div
          className="finance-tool-actions"
          role="group"
          aria-label="Ferramentas dos lançamentos"
        >
          <button
            type="button"
            className="finance-icon-button"
            aria-label="Buscar lançamentos"
            title="Buscar lançamentos"
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={() => show("search")}
          >
            <TaskIcon name="search" />
            {value.search && (
              <span className="finance-tool-dot" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="finance-icon-button"
            aria-label={`Filtros${chips.length ? ` (${chips.length})` : ""}`}
            title="Filtros"
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={() => show("filters")}
          >
            <TaskIcon name="filter" />
            {chips.length > 0 && (
              <span className="finance-tool-badge" aria-hidden="true">
                {chips.length}
              </span>
            )}
          </button>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="finance-filter-chips" aria-label="Filtros ativos">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              disabled={disabled}
              aria-label={`Remover filtro ${c.label}`}
              onClick={() =>
                onChange({ ...value, [c.key]: emptyHouseholdFilters[c.key] })
              }
            >
              {c.label}
              <TaskIcon name="close" />
            </button>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...emptyHouseholdFilters })}
          >
            Limpar filtros
          </button>
        </div>
      )}
      <TaskCardDialog
        open={active && open === "search"}
        title="Buscar lançamentos"
        onClose={() => setOpen(null)}
        className="finance-filter-dialog"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onChange({ ...value, search: draft.search.trim() });
            setOpen(null);
          }}
        >
          <div className="task-dialog-fields">
            <label>
              Buscar descrição
              <input
                type="search"
                name="search"
                maxLength={120}
                value={draft.search}
                onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                placeholder="Buscar uma compra ou acerto"
              />
            </label>
          </div>
          <footer className="task-dialog-actions">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, search: "" })}
            >
              Limpar busca
            </button>
            <button type="submit" className="primary-button">
              Buscar
            </button>
          </footer>
        </form>
      </TaskCardDialog>
      <TaskCardDialog
        open={active && open === "filters"}
        title="Filtrar lançamentos"
        onClose={() => setOpen(null)}
        className="finance-filter-dialog"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onChange({ ...draft, search: value.search });
            setOpen(null);
          }}
        >
          <div className="task-dialog-fields finance-filter-fields">
            <fieldset>
              <legend>Tipo de lançamento</legend>
              <div
                className="finance-kind-switch"
                role="group"
                aria-label="Tipo de lançamento"
              >
                {(
                  [
                    ["all", "Todos"],
                    ["expense", "Compras"],
                    ["settlement", "Acertos"],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    type="button"
                    key={kind}
                    aria-pressed={draft.kind === kind}
                    onClick={() => setDraft({ ...draft, kind })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label>
              Categoria do lançamento
              <select
                value={draft.categoryId ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, categoryId: e.target.value || null })
                }
              >
                <option value="">Todas as categorias</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quem pagou
              <select
                value={draft.payerUserId ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, payerUserId: e.target.value || null })
                }
              >
                <option value="">Qualquer pessoa</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Situação
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    status: e.target.value as typeof value.status,
                  })
                }
              >
                <option value="all">Todos os registros</option>
                <option value="active">Sem estorno</option>
                <option value="reversed">Com estorno e ajustes</option>
              </select>
            </label>
            <p>Os filtros alteram apenas a lista de lançamentos.</p>
          </div>
          <footer className="task-dialog-actions">
            <button
              type="button"
              onClick={() => {
                onChange({ ...emptyHouseholdFilters });
                setOpen(null);
              }}
            >
              Limpar filtros
            </button>
            <button type="submit" className="primary-button">
              Aplicar filtros
            </button>
          </footer>
        </form>
      </TaskCardDialog>
    </div>
  );
}
