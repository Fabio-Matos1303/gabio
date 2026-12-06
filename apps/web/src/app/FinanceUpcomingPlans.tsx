import { useEffect, useState } from "react";
import {
  planningOverviewSchema,
  type PlanningOverview,
} from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import { formatMinor } from "../lib/finance-format.js";

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));

function followingMonths(month: string) {
  if (!/^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(month)) return [];
  const [year, number] = month.split("-").map(Number);
  return [1, 2, 3]
    .map((offset) => new Date(Date.UTC(year!, number! - 1 + offset, 1)))
    .filter((date) => date.getUTCFullYear() <= 2100)
    .map((date) => date.toISOString().slice(0, 7));
}

type Result = { month: string; data: PlanningOverview | null };

export function FinanceUpcomingPlans({
  gateway,
  month,
  disabled,
  onMonth,
}: {
  gateway: AppGateway;
  month: string;
  disabled: boolean;
  onMonth: (month: string) => void;
}) {
  const [results, setResults] = useState<Result[] | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setResults(null);
    const months = followingMonths(month);
    void Promise.all(
      months.map(async (next): Promise<Result> => {
        try {
          const data = planningOverviewSchema.parse(
            await gateway.readFinancePlanning?.({ month: next }),
          );
          if (
            data.month !== next ||
            data.items.some((item) => !item.dueOn.startsWith(`${next}-`))
          )
            throw new Error("Mismatched planning month");
          return { month: next, data };
        } catch {
          return { month: next, data: null };
        }
      }),
    ).then((next) => {
      if (current) setResults(next);
    });
    return () => {
      current = false;
    };
  }, [gateway, month, retry]);

  return (
    <section
      className="sharing-surface finance-upcoming"
      aria-label="Próximos meses"
    >
      <h3>Próximos meses</h3>
      {!results ? (
        <p role="status">Carregando previsões futuras…</p>
      ) : results.length === 0 ? (
        <p>O planejamento está disponível até dezembro de 2100.</p>
      ) : (
        <>
          {results.map(({ month: next, data }) => {
            const items = data?.items
              .filter((item) => !item.eventId)
              .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
            const label = monthLabel(next);
            return (
              <section
                key={next}
                className="finance-upcoming-month"
                aria-label={label}
              >
                <div className="finance-upcoming-heading">
                  <h4>{label}</h4>
                  {items && (
                    <strong>
                      {formatMinor(
                        items.reduce(
                          (sum, item) => sum + BigInt(item.amountMinor),
                          0n,
                        ),
                      )}
                    </strong>
                  )}
                  <button
                    type="button"
                    className="finance-text-action"
                    disabled={disabled}
                    onClick={() => onMonth(next)}
                    aria-label={`Ver ${label}`}
                  >
                    Ver mês
                  </button>
                </div>
                {!items ? (
                  <p>Não foi possível carregar as previsões deste mês.</p>
                ) : items.length === 0 ? (
                  <p>Nenhuma conta pendente prevista.</p>
                ) : (
                  <ul className="finance-upcoming-items">
                    {items.slice(0, 5).map((item) => (
                      <li key={`${item.planId}:${item.dueOn}`}>
                        <span>
                          <strong>{item.description}</strong>
                          <small>
                            {item.dueOn.split("-").reverse().join("/")} ·{" "}
                            {item.cadence === "monthly"
                              ? "Mensal"
                              : item.cadence === "installments"
                                ? `Parcela ${item.installment}/${item.count}`
                                : "Avulsa"}
                          </small>
                        </span>
                        <strong>{formatMinor(item.amountMinor)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {items && items.length > 5 && (
                  <p>Mais {items.length - 5} contas previstas neste mês.</p>
                )}
              </section>
            );
          })}
          {results.some((result) => !result.data) && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setRetry((value) => value + 1)}
            >
              Tentar novamente
            </button>
          )}
        </>
      )}
    </section>
  );
}
