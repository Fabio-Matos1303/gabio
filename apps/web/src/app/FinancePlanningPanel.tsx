import { FinanceSaveState } from "./FinanceSaveState.js";
import "../dialog-pattern.css";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  planningCommandSchema,
  planningReceiptSchema,
  type PlanningCommand,
  type PlanningItem,
  type PlanningOverview,
  type PlanningProposal,
  type SplitPreference,
} from "@gabio/contracts";
import { parseBrlMinor } from "@gabio/domain";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { formatMinor } from "../lib/finance-format.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import { TaskIcon } from "./TaskIcon.js";
import { FinanceNavigation } from "./FinanceNavigation.js";
import { FinanceUpcomingPlans } from "./FinanceUpcomingPlans.js";
import { FinanceCategoryField } from "./FinanceCategoryField.js";
import { percent } from "./FinanceSplitPreferenceDialog.js";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bahia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const decimal = (minor: string) =>
  `${BigInt(minor) / 100n},${(BigInt(minor) % 100n).toString().padStart(2, "0")}`;
const dateLabel = (value: string) => value.split("-").reverse().join("/");
function basisPoints(value: string) {
  if (!/^\d{1,3}([,.]\d{1,2})?$/.test(value.trim()))
    throw new RangeError("Invalid percentage");
  const [whole, fraction = ""] = value.trim().split(/[,.]/);
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
type Mode = "create" | "budget" | "pay" | "detail" | null;
export function FinancePlanningPanel({
  gateway,
  initialMonth,
  onHouse,
  onLegacy,
  active = true,
  onPendingChange,
}: {
  gateway: AppGateway;
  initialMonth: string;
  onHouse: (month: string) => void;
  onLegacy: () => void;
  active?: boolean;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [month, setMonth] = useState(initialMonth),
    [data, setData] = useState<PlanningOverview | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const [directSave, setDirectSave] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState(""),
    [mode, setMode] = useState<Mode>(null),
    [selected, setSelected] = useState<PlanningItem | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({}),
    [cadence, setCadence] = useState("once");
  const [split, setSplit] = useState("equal"),
    [proposal, setProposal] = useState<PlanningProposal | null>(null);
  const mounted = useRef(false),
    generation = useRef(0),
    lock = useRef(false);
  const categoryPending = useRef(false);
  const [preference, setPreference] = useState<SplitPreference | null>(null);
  const enabled = !!(
    gateway.readFinancePlanning &&
    gateway.prepareFinancePlanning &&
    gateway.confirmFinancePlanning
  );
  const reload = useCallback(async () => {
    const id = ++generation.current;
    setLoading(true);
    setData(null);
    if (!gateway.readFinancePlanning) {
      setLoading(false);
      return;
    }
    try {
      const [result, splitPreference] = await Promise.all([
        gateway.readFinancePlanning({ month }),
        gateway.readOwnSplitPreference?.().catch(() => null) ??
          Promise.resolve(null),
      ]);
      if (mounted.current && id === generation.current) {
        setData(result);
        setRefreshKey((value) => value + 1);
        setPreference(splitPreference);
      }
    } catch {
      if (mounted.current && id === generation.current)
        setNotice("Não foi possível carregar o planejamento. Tente novamente.");
    } finally {
      if (mounted.current && id === generation.current) setLoading(false);
    }
  }, [gateway, month]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [reload]);
  function open(next: Mode, item: PlanningItem | null = null) {
    if (lock.current || uncertain) return;
    setMode(next);
    setSelected(item);
    setProposal(null);
    setNotice("");
    setCadence("once");
    setSplit("equal");
    setDraft(
      next === "pay" && item
        ? { amount: decimal(item.amountMinor), date: today() }
        : next === "budget"
          ? { amount: data?.budgetMinor ? decimal(data.budgetMinor) : "" }
          : { date: `${month}-01` },
    );
    if (
      next === "pay" &&
      item &&
      preference?.applicable &&
      preference.otherUserId &&
      data?.members.some((m) => m.userId === preference.actorUserId) &&
      data.members.some((m) => m.userId === preference.otherUserId)
    ) {
      setSplit(preference.splitMethod);
      if (preference.splitMethod === "percentage")
        setDraft({
          amount: decimal(item.amountMinor),
          date: today(),
          [preference.actorUserId]: percent(preference.ownBasisPoints),
          [preference.otherUserId]: percent(10000 - preference.ownBasisPoints),
        });
    }
  }
  async function prepare(command: PlanningCommand) {
    if (lock.current || !gateway.prepareFinancePlanning) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para revisar a operação.");
      return;
    }
    const direct = command.type !== "archive_plan";
    setDirectSave(direct);
    if (direct) onPendingChange?.(true);
    lock.current = true;
    setBusy(true);
    setNotice("");
    try {
      const result = await gateway.prepareFinancePlanning(
        planningCommandSchema.parse(command),
      );
      if (
        result.commandId !== command.commandId ||
        result.review.operation !== command.type
      )
        throw new Error("Mismatched proposal");
      if (mounted.current) {
        setProposal(result);
        if (direct) await confirm(result, true);
      }
    } catch (error) {
      if (direct) onPendingChange?.(false);
      if (mounted.current)
        setNotice(
          error instanceof GatewayError
            ? error.message
            : "Confira os valores, as datas e a divisão.",
        );
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data || lock.current || proposal) return;
    const form = new FormData(e.currentTarget);
    setDraft(
      Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])),
    );
    const base = { schemaVersion: 1 as const, commandId: crypto.randomUUID() };
    try {
      if (mode === "create")
        await prepare({
          ...base,
          type: "create_plan",
          payload: {
            description: String(form.get("description")),
            amountMinor: parseBrlMinor(String(form.get("amount"))),
            dueOn: String(form.get("date")),
            cadence: cadence as "once",
            count: cadence === "installments" ? Number(form.get("count")) : 1,
            categoryId: String(form.get("category") ?? "") || null,
          },
        });
      else if (mode === "budget")
        await prepare({
          ...base,
          type: "set_household_budget",
          payload: {
            month,
            amountMinor: parseBrlMinor(String(form.get("amount"))),
            expectedVersion: data.budgetVersion,
          },
        });
      else if (mode === "pay" && selected)
        await prepare({
          ...base,
          type: "pay_plan",
          payload: {
            planId: selected.planId,
            expectedVersion: selected.version,
            dueOn: selected.dueOn,
            occurredOn: String(form.get("date")),
            amountMinor: parseBrlMinor(String(form.get("amount"))),
            splitMethod: split as "equal",
            members: data.members.map((m) => ({
              userId: m.userId,
              value:
                split === "equal"
                  ? "1"
                  : split === "fixed"
                    ? String(form.get(m.userId)) === "0"
                      ? "0"
                      : parseBrlMinor(String(form.get(m.userId)))
                    : basisPoints(String(form.get(m.userId))),
            })),
          },
        });
    } catch {
      setNotice(
        "Confira o valor, a quantidade de parcelas e a divisão informados.",
      );
    }
  }
  async function confirm(
    currentProposal: PlanningProposal | null = proposal,
    lockHeld = false,
  ) {
    if (!currentProposal || (lock.current && !lockHeld)) return;
    if (!navigator.onLine) {
      setUncertain(true);
      onPendingChange?.(true);
      setNotice(
        "Conecte-se à internet para confirmar ou verificar a operação.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    onPendingChange?.(true);
    setNotice("");
    try {
      const receipt = planningReceiptSchema.parse(
        await gateway.confirmFinancePlanning!({
          commandId: currentProposal.commandId,
          proposalId: currentProposal.proposalId,
          confirmationHash: currentProposal.commandHash,
        }),
      );
      if (!mounted.current) return;
      if (
        receipt.commandId !== currentProposal.commandId ||
        receipt.commandHash !== currentProposal.commandHash
      )
        throw new Error("Mismatched planning receipt");
      onPendingChange?.(false);
      setUncertain(false);
      setProposal(null);
      setMode(null);
      setSelected(null);
      await reload();
      setNotice("Planejamento atualizado.");
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        setUncertain(false);
        setProposal(null);
        setMode(null);
        await reload();
        setNotice(
          "Os dados mudaram ou a revisão venceu. Abra a operação e revise novamente.",
        );
      } else {
        setUncertain(true);
        setNotice(
          "Resultado não verificado. Verifique a mesma confirmação para evitar duplicidade.",
        );
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const blocked = busy || uncertain || mode !== null;
  return (
    <section
      className="sharing-panel finance-workspace"
      aria-labelledby="planning-title"
    >
      <header className="section-heading">
        <h2 id="planning-title">Finanças</h2>
        <button
          type="button"
          className="primary-button"
          disabled={!data || blocked}
          onClick={() => open("create")}
        >
          <TaskIcon name="plus" /> Conta prevista
        </button>
      </header>
      <FinanceNavigation
        view="planning"
        month={month}
        onMonth={setMonth}
        disabled={blocked}
        onView={(v) => {
          if (v === "household") onHouse(month);
        }}
      />
      {notice && !mode && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {!enabled ? (
        <section className="sharing-surface">
          <h3>Planejamento indisponível</h3>
          <p>O planejamento da casa precisa estar habilitado neste ambiente.</p>
          <button type="button" onClick={onLegacy}>
            Consultar planejamento anterior
          </button>
        </section>
      ) : loading ? (
        <p role="status">Carregando planejamento…</p>
      ) : !data ? (
        <button type="button" onClick={() => void reload()}>
          Tentar novamente
        </button>
      ) : (
        <>
          <section
            className="sharing-surface finance-planning-summary"
            aria-label="Planejamento do mês"
          >
            <div>
              <span>Já realizado</span>
              <strong>{formatMinor(data.realizedMinor)}</strong>
            </div>
            <div>
              <span>Ainda previsto</span>
              <strong>{formatMinor(data.plannedMinor)}</strong>
            </div>
            <div>
              <span>Orçamento do mês</span>
              <strong>
                {data.budgetMinor
                  ? formatMinor(data.budgetMinor)
                  : "Não definido"}
              </strong>
              <button
                type="button"
                className="finance-text-action"
                disabled={blocked}
                onClick={() => open("budget")}
              >
                {data.budgetMinor ? "Alterar orçamento" : "Definir orçamento"}
              </button>
            </div>
            {data.budgetMinor && (
              <p className="finance-budget-remaining">
                {BigInt(data.budgetMinor) -
                  BigInt(data.realizedMinor) -
                  BigInt(data.plannedMinor) >=
                0n
                  ? "Disponível após as previsões: "
                  : "Acima do orçamento com as previsões: "}
                {formatMinor(
                  BigInt(data.budgetMinor) -
                    BigInt(data.realizedMinor) -
                    BigInt(data.plannedMinor) <
                    0n
                    ? -(
                        BigInt(data.budgetMinor) -
                        BigInt(data.realizedMinor) -
                        BigInt(data.plannedMinor)
                      )
                    : BigInt(data.budgetMinor) -
                        BigInt(data.realizedMinor) -
                        BigInt(data.plannedMinor),
                )}
              </p>
            )}
          </section>
          <section className="sharing-surface">
            <h3>Contas previstas</h3>
            {data.items.length === 0 ? (
              <div className="finance-empty">
                <p>Nenhuma conta prevista neste mês.</p>
                <button type="button" onClick={() => open("create")}>
                  Adicionar conta prevista
                </button>
              </div>
            ) : (
              <ul className="sharing-entries">
                {data.items.map((item) => (
                  <li key={`${item.planId}:${item.dueOn}`}>
                    <button type="button" onClick={() => open("detail", item)}>
                      <span>
                        <strong>{item.description}</strong>
                        <small>
                          {dateLabel(item.dueOn)} ·{" "}
                          {item.cadence === "monthly"
                            ? "Mensal"
                            : item.cadence === "installments"
                              ? `Parcela ${item.installment}/${item.count}`
                              : "Avulsa"}{" "}
                          ·{" "}
                          {item.eventId
                            ? "Pagamento registrado"
                            : item.dueOn < today()
                              ? "Vencida · pagamento não registrado"
                              : "Prevista"}
                        </small>
                      </span>
                      <strong>{formatMinor(item.amountMinor)}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <FinanceUpcomingPlans
            key={refreshKey}
            gateway={gateway}
            month={month}
            disabled={blocked}
            onMonth={setMonth}
          />
          <details className="finance-help">
            <summary>Como as previsões são consideradas</summary>
            <p>
              Previsões não alteram as despesas nem o acerto entre vocês. Ao
              pagar, registre o valor e a divisão. O realizado inclui somente o
              histórico compartilhado atual; os registros anteriores continuam
              separados.
            </p>
            <button type="button" disabled={blocked} onClick={onLegacy}>
              Consultar planejamento anterior
            </button>
          </details>
        </>
      )}
      <TaskCardDialog
        open={active && mode !== null}
        title={
          proposal && !directSave
            ? "Revise antes de confirmar"
            : mode === "create"
              ? "Nova conta prevista"
              : mode === "budget"
                ? "Orçamento da casa"
                : mode === "pay"
                  ? "Registrar pagamento da conta"
                  : "Detalhe da previsão"
        }
        closeLabel="Fechar"
        busy={busy || uncertain}
        canClose={() => !lock.current && !uncertain && !categoryPending.current}
        onClose={() => {
          if (lock.current || uncertain || categoryPending.current) return;
          setMode(null);
          setProposal(null);
          setNotice("");
        }}
        className="finance-operation-dialog"
      >
        <div className="finance-dialog-body">
          {notice && mode && <p role="alert">{notice}</p>}
          {proposal && directSave ? (
            <FinanceSaveState
              busy={busy}
              uncertain={uncertain}
              onRetry={() => void confirm()}
            />
          ) : proposal ? (
            <section aria-label="Revisão do planejamento">
              <p>
                <strong>{proposal.review.description}</strong>
              </p>
              <dl>
                <dt>Valor</dt>
                <dd>{formatMinor(proposal.review.amountMinor)}</dd>
                {proposal.review.dueOn && (
                  <>
                    <dt>Data prevista</dt>
                    <dd>{dateLabel(proposal.review.dueOn)}</dd>
                  </>
                )}
              </dl>
              {proposal.review.operation === "create_plan" && (
                <p>
                  {proposal.review.cadence === "monthly"
                    ? "Repete todo mês, até ser encerrada."
                    : proposal.review.cadence === "installments"
                      ? `Valor total dividido em ${proposal.review.count} parcelas mensais.`
                      : "Conta avulsa."}{" "}
                  Esta previsão não altera o acerto.
                </p>
              )}
              {proposal.review.operation === "create_plan" && (
                <p>
                  Categoria: {proposal.review.categoryName ?? "Sem categoria"}
                </p>
              )}
              {proposal.review.operation === "archive_plan" && (
                <p>
                  Encerra esta previsão e suas próximas ocorrências. Pagamentos
                  já registrados permanecem no histórico.
                </p>
              )}
              {proposal.review.sharing && (
                <>
                  <p>Pago por você. A despesa será compartilhada com a casa.</p>
                  <p>
                    Categoria:{" "}
                    {proposal.review.sharing.categoryName ?? "Sem categoria"}
                  </p>
                  {proposal.review.sharing.shares.map((s) => (
                    <p key={s.userId}>
                      {data?.members.find((m) => m.userId === s.userId)
                        ?.displayName ?? "Membro"}
                      : {formatMinor(s.amountMinor)}
                    </p>
                  ))}
                  <p>
                    Data do pagamento:{" "}
                    {dateLabel(proposal.review.sharing.occurredOn)}. O
                    aplicativo não transfere dinheiro.
                  </p>
                </>
              )}
              <footer className="sharing-actions">
                <button
                  type="button"
                  disabled={busy || uncertain}
                  onClick={() => setProposal(null)}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={() => void confirm()}
                >
                  {uncertain ? "Verificar salvamento" : "Confirmar operação"}
                </button>
              </footer>
            </section>
          ) : mode === "detail" && selected ? (
            <>
              <h3>{selected.description}</h3>
              <p>
                {formatMinor(selected.amountMinor)} ·{" "}
                {dateLabel(selected.dueOn)}
              </p>
              <p>
                {selected.eventId
                  ? "Pagamento já registrado. Consulte as contas da casa para ver ou corrigir a despesa."
                  : "Esta conta ainda não foi registrada como despesa."}
              </p>
              <div className="sharing-actions">
                {!selected.eventId && (
                  <button
                    type="button"
                    className="primary-button"
                    disabled={data?.members.length !== 2 || busy}
                    onClick={() => open("pay", selected)}
                  >
                    Registrar pagamento
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void prepare({
                      schemaVersion: 1,
                      commandId: crypto.randomUUID(),
                      type: "archive_plan",
                      payload: {
                        planId: selected.planId,
                        expectedVersion: selected.version,
                      },
                    })
                  }
                >
                  Encerrar previsão
                </button>
              </div>
            </>
          ) : (
            mode &&
            data && (
              <form onSubmit={(e) => void submit(e)}>
                {mode === "create" && (
                  <label>
                    Descrição
                    <input
                      name="description"
                      defaultValue={draft.description ?? ""}
                      required
                      maxLength={500}
                      disabled={busy}
                    />
                  </label>
                )}
                <label>
                  {mode === "create" && cadence === "installments"
                    ? "Valor total (R$)"
                    : "Valor (R$)"}
                  <input
                    name="amount"
                    defaultValue={draft.amount ?? ""}
                    inputMode="decimal"
                    required
                    pattern="[0-9]+([,.][0-9]{1,2})?"
                    maxLength={12}
                    disabled={busy}
                  />
                </label>
                {mode !== "budget" && (
                  <label>
                    {mode === "pay"
                      ? "Data do pagamento"
                      : "Primeiro vencimento"}
                    <input
                      name="date"
                      type="date"
                      min="2000-01-01"
                      max={mode === "pay" ? today() : "2100-12-31"}
                      defaultValue={draft.date ?? today()}
                      required
                      disabled={busy}
                    />
                  </label>
                )}
                {mode === "create" && (
                  <>
                    <label>
                      Repetição
                      <select
                        value={cadence}
                        disabled={busy}
                        onChange={(e) => setCadence(e.target.value)}
                      >
                        <option value="once">Não repete</option>
                        <option value="monthly">Todo mês</option>
                        <option value="installments">
                          Parcelamento mensal
                        </option>
                      </select>
                    </label>
                    {cadence === "installments" && (
                      <label>
                        Quantidade de parcelas
                        <input
                          name="count"
                          type="number"
                          min={2}
                          max={120}
                          required
                          defaultValue={draft.count ?? "2"}
                          disabled={busy}
                        />
                      </label>
                    )}
                    <FinanceCategoryField
                      gateway={gateway}
                      categories={data.categories}
                      value={draft.category ?? ""}
                      onChange={(id) =>
                        setDraft((previous) => ({ ...previous, category: id }))
                      }
                      active={active}
                      disabled={busy}
                      onCatalogChange={(categories) =>
                        setData((previous) =>
                          previous ? { ...previous, categories } : previous,
                        )
                      }
                      onPendingChange={(pending) => {
                        categoryPending.current = pending;
                        onPendingChange?.(pending);
                      }}
                    />
                  </>
                )}
                {mode === "pay" && (
                  <>
                    <p>Pago por você. Confira a divisão antes de registrar.</p>
                    {selected?.categoryId &&
                      !data.categories.some(
                        (c) => c.id === selected.categoryId,
                      ) && (
                        <p>
                          A categoria anterior não está disponível. Este
                          pagamento ficará sem categoria.
                        </p>
                      )}
                    <label>
                      Divisão
                      <select
                        value={split}
                        disabled={busy}
                        onChange={(e) => setSplit(e.target.value)}
                      >
                        <option value="equal">Meio a meio</option>
                        <option value="percentage">Por percentual</option>
                        <option value="fixed">Por valores</option>
                      </select>
                    </label>
                    {split !== "equal" &&
                      data.members.map((m) => (
                        <label key={`${split}:${m.userId}`}>
                          {m.displayName} ({split === "percentage" ? "%" : "R$"}
                          )
                          <input
                            name={m.userId}
                            inputMode="decimal"
                            required
                            defaultValue={
                              draft[m.userId] ??
                              (split === "percentage" ? "50" : "")
                            }
                            disabled={busy}
                          />
                        </label>
                      ))}
                  </>
                )}
                <footer className="sharing-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={busy}
                  >
                    {busy ? "Salvando…" : "Salvar"}
                  </button>
                </footer>
              </form>
            )
          )}
        </div>
      </TaskCardDialog>
    </section>
  );
}
