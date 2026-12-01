import { useId } from "react";
import type { FinanceAccount, FinanceCategory } from "../lib/app-gateway.js";
import { TaskIcon } from "./TaskIcon.js";

export type FinanceTransactionDraft = {
  accountId: string;
  direction: "income" | "expense";
  amount: string;
  description: string;
  date: string;
  month: string;
  frequency: "monthly" | "weekly" | "yearly";
  installmentCount: string;
  visibility: "household" | "private";
};
export const emptyTransactionDraft: FinanceTransactionDraft = {
  accountId: "",
  direction: "expense",
  amount: "",
  description: "",
  date: "",
  month: "",
  frequency: "monthly",
  installmentCount: "",
  visibility: "household",
};

export function FinanceTransactionFields({
  mode = "transaction",
  draft,
  onDraftChange,
  accounts,
  categories,
  categoryId,
  onCategoryChange,
  onCreateCategory,
}: {
  mode?: "transaction" | "recurrence" | "installment" | "budget";
  draft: FinanceTransactionDraft;
  onDraftChange: (draft: FinanceTransactionDraft) => void;
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  categoryId: string;
  onCategoryChange: (id: string) => void;
  onCreateCategory: (context: {
    kind: "income" | "expense";
    visibility: "private" | "household";
  }) => void;
}) {
  const categoryInputId = useId();
  const { accountId } = draft;
  const isBudget = mode === "budget";
  const direction =
    mode === "installment" || isBudget ? "expense" : draft.direction;
  const creationLabel =
    mode === "transaction"
      ? "Criar categoria neste lançamento"
      : "Criar categoria neste planejamento";
  const account = accounts.find((item) => item.id === accountId);
  const visibility = isBudget
    ? draft.visibility
    : (account?.visibility ?? "household");
  const availableCategories = categories.filter(
    (item) =>
      (item.kind === "both" || item.kind === direction) &&
      (visibility !== "household" || item.visibility === "household"),
  );
  const selectedCategory = availableCategories.some(
    (item) => item.id === categoryId,
  )
    ? categoryId
    : "";
  return (
    <div className="finance-entry-fields">
      {(mode === "transaction" || mode === "recurrence") && (
        <fieldset className="finance-entry-type">
          <legend>Tipo</legend>
          <div className="finance-entry-segments">
            {(
              [
                ["expense", "Despesa"],
                ["income", "Receita"],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="direction"
                  value={value}
                  checked={direction === value}
                  onChange={() => {
                    onDraftChange({ ...draft, direction: value });
                    onCategoryChange("");
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {isBudget && (
        <fieldset className="finance-entry-type">
          <legend>Visibilidade</legend>
          <div className="finance-entry-segments">
            {(
              [
                ["household", "Da casa"],
                ["private", "Pessoal"],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="visibility"
                  value={value}
                  checked={draft.visibility === value}
                  onChange={() => {
                    onDraftChange({ ...draft, visibility: value });
                    onCategoryChange("");
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div
        className={`finance-entry-value-row${isBudget ? " finance-entry-budget-value" : ""}`}
      >
        <label className="finance-entry-amount">
          {mode === "installment"
            ? "Valor total (R$)"
            : isBudget
              ? "Limite (R$)"
              : "Valor (R$)"}
          <input
            value={draft.amount}
            onChange={(event) =>
              onDraftChange({ ...draft, amount: event.target.value })
            }
            name="amount"
            inputMode="decimal"
            type="number"
            min="0.01"
            max="90071992547409.91"
            step="0.01"
            placeholder="0,00"
            required
          />
        </label>
        <label>
          {isBudget ? "Mês" : mode === "transaction" ? "Data" : "Primeira data"}
          <input
            name={isBudget ? "month" : "date"}
            type={isBudget ? "month" : "date"}
            required
            value={isBudget ? draft.month : draft.date}
            onChange={(event) =>
              onDraftChange({
                ...draft,
                [isBudget ? "month" : "date"]: event.target.value,
              })
            }
          />
        </label>
      </div>
      {!isBudget && (
        <label>
          Descrição
          <input
            value={draft.description}
            onChange={(event) =>
              onDraftChange({ ...draft, description: event.target.value })
            }
            name="description"
            placeholder="Com o que foi esse lançamento?"
            required
            maxLength={500}
          />
        </label>
      )}
      {mode === "recurrence" && (
        <label className="finance-entry-option">
          Frequência
          <select
            name="frequency"
            aria-label="Frequência"
            value={draft.frequency}
            onChange={(event) =>
              onDraftChange({
                ...draft,
                frequency: event.target
                  .value as FinanceTransactionDraft["frequency"],
              })
            }
          >
            <option value="monthly">Mensal</option>
            <option value="weekly">Semanal</option>
            <option value="yearly">Anual</option>
          </select>
        </label>
      )}
      {mode === "installment" && (
        <label className="finance-entry-option">
          Parcelas
          <input
            name="installmentCount"
            type="number"
            min="2"
            max="120"
            required
            value={draft.installmentCount}
            onChange={(event) =>
              onDraftChange({ ...draft, installmentCount: event.target.value })
            }
          />
        </label>
      )}
      <div
        className={
          isBudget
            ? "finance-entry-budget-category"
            : "finance-entry-context-row"
        }
      >
        {!isBudget && (
          <label>
            Conta
            <select
              aria-label="Conta"
              name="accountId"
              value={accountId}
              required
              onChange={(event) => {
                onDraftChange({ ...draft, accountId: event.target.value });
                onCategoryChange("");
              }}
            >
              <option value="">Selecione</option>
              {accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="finance-entry-category">
          <div className="finance-entry-category-heading">
            <label htmlFor={categoryInputId}>Categoria</label>
            <button
              type="button"
              className="icon-button"
              aria-label={creationLabel}
              title="Criar categoria"
              disabled={!isBudget && !account}
              onClick={() =>
                (isBudget || account) &&
                onCreateCategory({ kind: direction, visibility })
              }
            >
              <TaskIcon name="plus" />
            </button>
          </div>
          <select
            id={categoryInputId}
            name="categoryId"
            required={isBudget}
            value={selectedCategory}
            onChange={(event) => onCategoryChange(event.target.value)}
          >
            <option value="">
              {isBudget ? "Escolha uma categoria" : "Sem categoria"}
            </option>
            {availableCategories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!isBudget && (
        <input type="hidden" name="visibility" value={visibility} />
      )}
      <p className="finance-entry-visibility">
        {isBudget
          ? "Limite de gastos da categoria para o mês selecionado."
          : account
            ? account.visibility === "private"
              ? "Conta privada · visível só para você."
              : "Conta compartilhada · visível para a casa."
            : "Escolha a conta para definir a visibilidade e criar categorias."}
      </p>
    </div>
  );
}
