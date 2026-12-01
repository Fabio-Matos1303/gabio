import type { Task } from "@gabio/contracts";
import { useEffect, useMemo, useState } from "react";

import type { AppGateway, FinanceSnapshot } from "../lib/app-gateway.js";
import {
  formatMinor,
  monthKeyInHouseholdTimezone,
} from "../lib/finance-format.js";

const emptyFinance: FinanceSnapshot = {
  accounts: [],
  categories: [],
  transactions: [],
  budgets: [],
  recurrences: [],
};
function financeMonths() {
  const [year, month] = monthKeyInHouseholdTimezone(new Date())
    .split("-")
    .map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year!, month! - 1 - (5 - index), 1, 12));
    return {
      key: date.toISOString().slice(0, 7),
      label: new Intl.DateTimeFormat("pt-BR", {
        month: "short",
        timeZone: "UTC",
      })
        .format(date)
        .replace(".", ""),
    };
  });
}

export function HomeInsights({
  gateway,
  active = true,
}: {
  gateway: AppGateway;
  active?: boolean;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [finance, setFinance] = useState(emptyFinance);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [personalFlow, setPersonalFlow] = useState<Array<{
    key: string;
    income: bigint;
    expense: bigint;
  }> | null>(null);
  const months = useMemo(financeMonths, []);

  useEffect(() => {
    if (!active) {
      setLoading(true);
      setFinance(emptyFinance);
      setPersonalFlow(null);
      return;
    }
    let live = true;
    setLoading(true);
    setFailed(false);
    setPersonalFlow(null);
    setFinance(emptyFinance);
    const financial = gateway.readPersonalFinance
      ? Promise.all(
          months.map(async (month) => {
            const result = await gateway.readPersonalFinance!({
              month: month.key,
              offset: 0,
              kind: "all",
              search: "",
            });
            return {
              key: month.key,
              income: BigInt(result.incomeMinor),
              expense: BigInt(result.expenseMinor),
            };
          }),
        ).then((personal) => ({ personal, legacy: emptyFinance }))
      : gateway.loadFinance().then((legacy) => ({ personal: null, legacy }));
    Promise.all([gateway.listTasks(), financial])
      .then(([nextTasks, nextFinance]) => {
        if (!live) return;
        setTasks(nextTasks);
        setFinance(nextFinance.legacy);
        setPersonalFlow(nextFinance.personal);
        setFailed(false);
      })
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [gateway, months, active]);

  const taskCounts = useMemo(
    () => ({
      open: tasks.filter((task) => task.status === "open").length,
      inProgress: tasks.filter((task) => task.status === "in_progress").length,
      completed: tasks.filter((task) => task.status === "completed").length,
    }),
    [tasks],
  );
  const activeTasks = taskCounts.open + taskCounts.inProgress;
  const taskTotal = activeTasks + taskCounts.completed || 1;
  const cashFlow = months.map((month) => {
    const personal = personalFlow?.find((item) => item.key === month.key);
    if (personal)
      return { ...month, income: personal.income, expense: personal.expense };
    const transactions = finance.transactions.filter(
      (item) =>
        item.status === "posted" && item.occurredOn.startsWith(month.key),
    );
    return {
      ...month,
      income: transactions
        .filter((item) => item.direction === "income")
        .reduce((total, item) => total + BigInt(item.amountMinor), 0n),
      expense: transactions
        .filter((item) => item.direction === "expense")
        .reduce((total, item) => total + BigInt(item.amountMinor), 0n),
    };
  });
  const current = cashFlow.at(-1) ?? { income: 0n, expense: 0n };
  const largestValue = cashFlow
    .flatMap((month) => [month.income, month.expense])
    .reduce((max, value) => (value > max ? value : max), 1n);
  const barHeight = (value: bigint) =>
    value <= 0n
      ? 0
      : Math.max(3, Number((value * 10000n) / largestValue) / 100);

  if (loading || failed) {
    return (
      <section
        className="home-insights"
        aria-label="Indicadores da casa"
        aria-busy={loading}
      >
        <p
          className="glass-surface insight-state"
          role={failed ? "alert" : "status"}
        >
          {failed
            ? "Não foi possível carregar os indicadores da casa."
            : "Carregando indicadores…"}
        </p>
      </section>
    );
  }

  return (
    <section
      className="home-insights"
      aria-label="Indicadores da casa"
      aria-busy={loading}
    >
      <article className="insight-card glass-surface tasks-insight">
        <div className="insight-heading">
          <div>
            <h2>Tarefas</h2>
            <p className="insight-value">
              {activeTasks} <span>ativas</span>
            </p>
          </div>
          <a href="#tarefas">
            Ver tarefas <span aria-hidden="true">↗</span>
          </a>
        </div>
        {tasks.length === 0 && (
          <p className="insight-empty">Nenhuma tarefa cadastrada.</p>
        )}
        <div className="task-progress" aria-hidden="true">
          <i
            className="open"
            style={{ width: `${(taskCounts.open / taskTotal) * 100}%` }}
          />
          <i
            className="in-progress"
            style={{ width: `${(taskCounts.inProgress / taskTotal) * 100}%` }}
          />
          <i
            className="completed"
            style={{ width: `${(taskCounts.completed / taskTotal) * 100}%` }}
          />
        </div>
        <dl className="task-stat-list">
          <div>
            <dt>A fazer</dt>
            <dd>{taskCounts.open}</dd>
          </div>
          <div>
            <dt>Em andamento</dt>
            <dd>{taskCounts.inProgress}</dd>
          </div>
          <div>
            <dt>Concluídas</dt>
            <dd>{taskCounts.completed}</dd>
          </div>
        </dl>
      </article>
      <article className="insight-card glass-surface finance-insight">
        <div className="insight-heading">
          <div>
            <h2>{personalFlow ? "Meu financeiro" : "Finanças"}</h2>
            <p className="insight-value">
              {formatMinor(current.income - current.expense)}
            </p>
            <p className="insight-caption">
              {personalFlow ? "Meu resultado do mês" : "Resultado do mês"}
            </p>
          </div>
          <a href="#financas">
            Ver finanças <span aria-hidden="true">↗</span>
          </a>
        </div>
        {cashFlow.some(
          (month) => month.income !== 0n || month.expense !== 0n,
        ) ? (
          <div
            className="cash-chart"
            aria-label={
              personalFlow
                ? "Minhas receitas e despesas dos últimos seis meses"
                : "Entradas e saídas dos últimos seis meses"
            }
          >
            {cashFlow.map((month) => (
              <div className="cash-month" key={month.key}>
                <div aria-hidden="true">
                  <i
                    className="income"
                    hidden={month.income <= 0n}
                    style={{
                      height: `${barHeight(month.income)}%`,
                    }}
                  />
                  <i
                    className="expense"
                    hidden={month.expense <= 0n}
                    style={{
                      height: `${barHeight(month.expense)}%`,
                    }}
                  />
                </div>
                <span>{month.label}</span>
                <span className="sr-only">
                  {month.key}: receitas {formatMinor(month.income)}; despesas{" "}
                  {formatMinor(month.expense)}.
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="insight-empty">
            Nenhum lançamento nos últimos seis meses.
          </p>
        )}
        {cashFlow.some((month) => month.income < 0n || month.expense < 0n) && (
          <section aria-label="Ajustes líquidos por estorno">
            <p>
              Valores negativos são ajustes líquidos de estornos e aparecem
              abaixo, sem barra positiva.
            </p>
            <ul>
              {cashFlow
                .filter((month) => month.income < 0n || month.expense < 0n)
                .map((month) => (
                  <li key={month.key}>
                    {month.label}/{month.key.slice(0, 4)}:{" "}
                    {month.income < 0n
                      ? `receitas ${formatMinor(month.income)}`
                      : ""}
                    {month.income < 0n && month.expense < 0n ? "; " : ""}
                    {month.expense < 0n
                      ? `despesas ${formatMinor(month.expense)}`
                      : ""}
                  </li>
                ))}
            </ul>
          </section>
        )}
        <div className="finance-legend">
          <span className="income">
            {personalFlow ? "Receitas" : "Entradas"}{" "}
            {formatMinor(current.income)}
          </span>
          <span className="expense">
            {personalFlow ? "Despesas" : "Saídas"}{" "}
            {formatMinor(current.expense)}
          </span>
        </div>
      </article>
    </section>
  );
}
