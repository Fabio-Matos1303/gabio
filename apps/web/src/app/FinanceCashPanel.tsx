import { useCallback, useEffect, useRef, useState } from "react";
import type { FinanceCashOverview, FinanceCashEntry } from "@gabio/contracts";
import type { AppGateway } from "../lib/app-gateway.js";
import { formatMinor } from "../lib/finance-format.js";
import {
  FinanceAmendmentDialog,
  type AmendmentRequest,
} from "./FinanceAmendmentDialog.js";

export function FinanceCashPanel({
  gateway,
  month,
  onBack,
  active = true,
  onPendingChange,
}: {
  gateway: AppGateway;
  month: string;
  onBack: () => void;
  active?: boolean;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [data, setData] = useState<FinanceCashOverview | null>(null),
    [entries, setEntries] = useState<FinanceCashEntry[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<string | null>(null),
    [request, setRequest] = useState<AmendmentRequest | null>(null);
  const alive = useRef(false),
    generation = useRef(0),
    inFlight = useRef(false);
  const reload = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setData(null);
    setEntries([]);
    try {
      const next = await gateway.readFinanceCash!({ month, offset: 0 });
      if (alive.current && generation.current === current) {
        setData(next);
        setEntries(next.entries);
      }
    } catch {
      if (alive.current && generation.current === current)
        setNotice(
          "Não foi possível carregar seus movimentos. Tente novamente.",
        );
    } finally {
      if (alive.current && generation.current === current) setLoading(false);
    }
  }, [gateway, month]);
  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
      generation.current++;
    };
  }, [reload]);
  async function more() {
    if (inFlight.current || !data) return;
    inFlight.current = true;
    setBusy(true);
    const current = generation.current;
    try {
      const next = await gateway.readFinanceCash!({
        month,
        offset: entries.length,
      });
      if (!alive.current || current !== generation.current) return;
      if (next.snapshotToken !== data.snapshotToken) {
        await reload();
        setNotice("Os movimentos mudaram. A lista foi atualizada.");
      } else {
        setData(next);
        setEntries((previous) => [...previous, ...next.entries]);
      }
    } catch {
      if (alive.current)
        setNotice("Não foi possível carregar mais movimentos.");
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="sharing-panel" aria-labelledby="cash-title">
      <header className="section-heading finance-page-heading">
        <h2 id="cash-title">Movimentos das minhas contas</h2>
        <button type="button" onClick={onBack}>
          Voltar ao meu financeiro
        </button>
      </header>
      <p>
        Mês {month.split("-").reverse().join("/")}. Movimentos registrados, sem
        integração bancária.
      </p>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando movimentos…</p>
      ) : !data ? (
        <button type="button" onClick={() => void reload()}>
          Tentar novamente
        </button>
      ) : (
        <>
          <section className="sharing-surface">
            <h3>Fluxo registrado do mês</h3>
            <p>Entradas: {formatMinor(data.incomeMinor)}</p>
            <p>Saídas: {formatMinor(data.expenseMinor)}</p>
            <p className="sharing-total">{formatMinor(data.netMinor)}</p>
            <p>
              Esta diferença considera somente os registros nas suas contas. Não
              é saldo bancário nem despesa econômica.
            </p>
          </section>
          <section className="sharing-surface">
            <h3>Movimentos privados</h3>
            {entries.length === 0 ? (
              <p>Nenhum movimento neste mês.</p>
            ) : (
              <ul className="sharing-entries">
                {entries.map((entry) => (
                  <li key={`${entry.source}:${entry.id}`}>
                    <div className="cash-entry">
                      <span>
                        <strong>{entry.description}</strong>
                        <small>
                          {entry.occurredOn.split("-").reverse().join("/")} ·{" "}
                          {entry.accountName} ·{" "}
                          {entry.direction === "income" ? "Entrada" : "Saída"}
                          {entry.reversalOfId ? " · Estorno" : ""}
                        </small>
                      </span>
                      <strong>{formatMinor(entry.amountMinor)}</strong>
                      {entry.canReconcile && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setRequest({
                              mode: "cash",
                              eventId: entry.originEventId!,
                            })
                          }
                        >
                          Conciliar meu acerto
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {data.hasMore && (
              <button type="button" disabled={busy} onClick={() => void more()}>
                Carregar mais
              </button>
            )}
          </section>
        </>
      )}
      {request && (
        <FinanceAmendmentDialog
          gateway={gateway}
          request={request}
          active={active}
          onPendingChange={onPendingChange}
          onClose={() => setRequest(null)}
          onDone={(message) => {
            setRequest(null);
            setNotice(message);
            void reload();
          }}
        />
      )}
    </section>
  );
}
