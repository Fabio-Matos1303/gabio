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
  sharingCommandSchema,
  type SharingCommand,
  type SharingEvent,
  type SharingOverview,
  type SharingProposal,
  type HouseholdCursor,
  type HouseholdFinanceOverview,
  type SplitPreference,
} from "@gabio/contracts";
import { parseBrlMinor } from "@gabio/domain";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import {
  formatMinor,
  monthKeyInHouseholdTimezone,
} from "../lib/finance-format.js";
import "../finance-sharing.css";
import { FinancePersonalPanel } from "./FinancePersonalPanel.js";
import { FinanceHouseholdFilters } from "./FinanceHouseholdFilters.js";
import { TaskIcon } from "./TaskIcon.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import { FinanceNavigation } from "./FinanceNavigation.js";
import { HelpTooltip } from "./HelpTooltip.js";
import "../integration-settings.css";
import { FinancePlanningPanel } from "./FinancePlanningPanel.js";
import { FinanceCategoryField } from "./FinanceCategoryField.js";
import {
  FinanceSplitPreferenceDialog,
  percent,
} from "./FinanceSplitPreferenceDialog.js";
import {
  FinanceAmendmentDialog,
  type AmendmentRequest,
} from "./FinanceAmendmentDialog.js";

type FormMode = "expense" | "settlement" | "detail" | "balance" | null;
const todayInHousehold = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bahia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export function FinanceSharingPanel({
  gateway,
  onLegacy,
  active = true,
  onPendingChange,
}: {
  gateway: AppGateway;
  onLegacy: (area?: "parameters" | "planning" | "transactions") => void;
  active?: boolean;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [month, setMonth] = useState(() =>
    monthKeyInHouseholdTimezone(new Date()),
  );
  const [data, setData] = useState<SharingOverview | null>(null);
  const [entries, setEntries] = useState<SharingEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<FormMode>(null);
  const [selected, setSelected] = useState<SharingEvent | null>(null);
  const [amendment, setAmendment] = useState<AmendmentRequest | null>(null);
  const [splitMethod, setSplitMethod] = useState("equal");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [directSave, setDirectSave] = useState(false);
  const [proposal, setProposal] = useState<SharingProposal | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [context, setContext] = useState<"household" | "own" | "planning">(
    "household",
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [filters, setFilters] = useState({
    kind: "all" as "all" | "expense" | "settlement",
    categoryId: null as string | null,
    payerUserId: null as string | null,
    status: "all" as "all" | "active" | "reversed",
    search: "",
  });
  const [cursor, setCursor] = useState<HouseholdCursor | null>(null);
  const [filterCategories, setFilterCategories] = useState<
    HouseholdFinanceOverview["filterCategories"]
  >([]);
  const [preference, setPreference] = useState<SplitPreference | null>(null),
    [preferenceOpen, setPreferenceOpen] = useState(false);
  const request = useRef(0);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const categoryPending = useRef(false);

  const reload = useCallback(async () => {
    const generation = ++request.current;
    setLoading(true);
    setData(null);
    setEntries([]);
    try {
      const [result, defaultSplit] = await Promise.all([
        gateway.readFinanceHousehold
          ? gateway.readFinanceHousehold({ month, ...filters, cursor: null })
          : gateway.readFinanceSharing!({ month, offset: 0 }),
        gateway.readOwnSplitPreference
          ? gateway.readOwnSplitPreference().catch(() => null)
          : Promise.resolve(null),
      ]);
      if (mounted.current && request.current === generation) {
        setData(result);
        setEntries(result.entries);
        setPreference(defaultSplit);
        setCursor(
          "nextCursor" in result
            ? (result as HouseholdFinanceOverview).nextCursor
            : null,
        );
        setFilterCategories(
          "filterCategories" in result
            ? (result as HouseholdFinanceOverview).filterCategories
            : result.categories,
        );
      }
    } catch {
      if (mounted.current && request.current === generation)
        setNotice(
          "Não foi possível carregar as despesas da casa. Tente novamente.",
        );
    } finally {
      if (mounted.current && request.current === generation) setLoading(false);
    }
  }, [gateway, month, filters]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      request.current++;
    };
  }, [reload]);

  const name = (id: string) =>
    data?.members.find((m) => m.userId === id)?.displayName ?? "Membro";
  const ownCredit = BigInt(data?.creditMinor ?? "0");
  const other = data?.members.find((m) => m.userId !== data.actorUserId);
  function closeDialog() {
    if (inFlight.current || uncertain || categoryPending.current) return;
    setMode(null);
    setProposal(null);
    setSelected(null);
    setNotice(null);
  }
  function open(next: FormMode, event: SharingEvent | null = null) {
    if (inFlight.current) return;
    setDraft({});
    if (next === "settlement" && ownCredit < 0n) {
      const total = -ownCredit;
      setDraft({
        amount: `${total / 100n},${(total % 100n).toString().padStart(2, "0")}`,
      });
    }
    setNotice(null);
    setProposal(null);
    setSplitMethod("equal");
    if (
      next === "expense" &&
      preference?.applicable &&
      preference.otherUserId === other?.userId &&
      preference.actorUserId === data?.actorUserId
    ) {
      setSplitMethod(preference.splitMethod);
      if (preference.splitMethod === "percentage")
        setDraft({
          [preference.actorUserId]: percent(preference.ownBasisPoints),
          [preference.otherUserId]: percent(10000 - preference.ownBasisPoints),
        });
    }
    setSelected(event);
    setMode(next);
  }
  async function prepare(command: SharingCommand) {
    if (inFlight.current) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para salvar.");
      return;
    }
    const direct = command.type.startsWith("create_");
    setDirectSave(direct);
    inFlight.current = true;
    if (direct) onPendingChange?.(true);
    setBusy(true);
    setNotice(null);
    try {
      const next = await gateway.prepareFinanceSharing!(
        sharingCommandSchema.parse(command),
      );
      if (
        next.commandId !== command.commandId ||
        next.review.operation !== command.type
      )
        throw new Error("Mismatched proposal");
      if (mounted.current) {
        setProposal(next);
        if (direct) await confirm(next, true);
      }
    } catch (error) {
      if (direct) onPendingChange?.(false);
      if (mounted.current)
        setNotice(
          error instanceof GatewayError
            ? error.message
            : "Confira o valor, a data e a divisão informados.",
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy || proposal) return;
    const form = new FormData(event.currentTarget);
    setDraft(
      Object.fromEntries(
        [...form.entries()].map(([key, value]) => [key, String(value)]),
      ),
    );
    try {
      const base = {
        schemaVersion: 2 as const,
        commandId: crypto.randomUUID(),
      };
      if (mode === "detail" && selected) {
        await prepare({
          ...base,
          type: "reverse_shared_event",
          payload: { eventId: selected.id, reason: String(form.get("reason")) },
        });
      } else if (mode === "settlement" && other) {
        await prepare({
          ...base,
          type: "create_settlement",
          payload: {
            toUserId: other.userId,
            amountMinor: parseBrlMinor(String(form.get("amount"))),
            currencyCode: "BRL",
            occurredOn: String(form.get("date")),
          },
        });
      } else {
        const members = data.members.map((member) => {
          const value = String(form.get(member.userId) ?? "1");
          return {
            userId: member.userId,
            value:
              splitMethod === "equal"
                ? "1"
                : splitMethod === "fixed"
                  ? value.trim() === "0"
                    ? "0"
                    : parseBrlMinor(value)
                  : percentBasisPoints(value),
          };
        });
        await prepare(
          sharingCommandSchema.parse({
            ...base,
            type: "create_shared_expense",
            payload: {
              description: String(form.get("description")),
              amountMinor: parseBrlMinor(String(form.get("amount"))),
              currencyCode: "BRL",
              occurredOn: String(form.get("date")),
              categoryId: form.get("category") || null,
              splitMethod,
              members,
            },
          }),
        );
      }
    } catch {
      setNotice(
        "Confira os valores. A divisão deve corresponder ao total, ou somar 100%.",
      );
    }
  }
  async function confirm(currentProposal = proposal, lockHeld = false) {
    if (!currentProposal || (inFlight.current && !lockHeld)) return;
    if (!navigator.onLine) {
      setUncertain(true);
      onPendingChange?.(true);
      setNotice(
        "Conecte-se à internet para confirmar ou verificar a operação.",
      );
      return;
    }
    inFlight.current = true;
    onPendingChange?.(true);
    setBusy(true);
    setNotice(null);
    try {
      await gateway.confirmFinanceSharing!({
        commandId: currentProposal.commandId,
        proposalId: currentProposal.proposalId,
        confirmationHash: currentProposal.commandHash,
      });
      if (!mounted.current) return;
      onPendingChange?.(false);
      setMode(null);
      setProposal(null);
      setUncertain(false);
      setSelected(null);
      setNotice("Operação registrada.");
      await reload();
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        setProposal(null);
        setUncertain(false);
        setMode(null);
        await reload();
        setNotice(
          "Os dados mudaram ou a revisão venceu. Abra a operação e revise novamente.",
        );
      } else {
        setUncertain(true);
        setNotice(
          "O resultado ainda não foi verificado. Use Verificar confirmação para consultar a mesma operação sem duplicá-la.",
        );
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function loadMore() {
    if (!data || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const generation = request.current;
    try {
      const next = gateway.readFinanceHousehold
        ? await gateway.readFinanceHousehold({ month, ...filters, cursor })
        : await gateway.readFinanceSharing!({ month, offset: entries.length });
      if (!mounted.current || request.current !== generation) return;
      if (next.revision !== data.revision) {
        await reload();
        setNotice("O histórico mudou. A lista foi atualizada.");
      } else {
        setData(next);
        setEntries((previous) => [...previous, ...next.entries]);
        if ("nextCursor" in next)
          setCursor((next as HouseholdFinanceOverview).nextCursor);
      }
    } catch (error) {
      if (
        mounted.current &&
        request.current === generation &&
        error instanceof GatewayError &&
        error.kind === "conflict"
      ) {
        await reload();
        setNotice(
          "O histórico mudou. A lista foi atualizada, mantendo os filtros.",
        );
        return;
      }
      if (mounted.current)
        setNotice("Não foi possível carregar mais registros.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  if (context === "own" && gateway.readPersonalFinance)
    return (
      <FinancePersonalPanel
        gateway={gateway}
        initialMonth={month}
        active={active}
        onPendingChange={onPendingChange}
        onLegacy={() => onLegacy("parameters")}
        onHouse={(nextMonth) => {
          setContext("household");
          if (nextMonth === month) void reload();
          else setMonth(nextMonth);
        }}
      />
    );

  if (context === "planning")
    return (
      <FinancePlanningPanel
        gateway={gateway}
        initialMonth={month}
        active={active}
        onPendingChange={onPendingChange}
        onLegacy={() => onLegacy("planning")}
        onHouse={(nextMonth) => {
          setContext("household");
          if (nextMonth === month) void reload();
          else setMonth(nextMonth);
        }}
      />
    );
  const blocked =
    busy || uncertain || mode !== null || preferenceOpen || amendment !== null;
  return (
    <section
      className="sharing-panel finance-workspace"
      aria-labelledby="sharing-title"
    >
      {preferenceOpen && preference && (
        <FinanceSplitPreferenceDialog
          gateway={gateway}
          preference={preference}
          active={active}
          onPendingChange={onPendingChange}
          onClose={() => setPreferenceOpen(false)}
          onDone={() => {
            setPreferenceOpen(false);
            setNotice("Divisão padrão salva para suas próximas compras.");
            void reload();
          }}
        />
      )}
      {amendment && (
        <FinanceAmendmentDialog
          gateway={gateway}
          request={amendment}
          active={active}
          onPendingChange={onPendingChange}
          onClose={() => {
            setAmendment(null);
            setSelected(null);
          }}
          onDone={(message) => {
            setAmendment(null);
            setSelected(null);
            setNotice(message);
            void reload();
          }}
        />
      )}
      <header className="section-heading finance-page-heading">
        <h2 id="sharing-title">Finanças</h2>
        <button
          type="button"
          className="primary-button"
          aria-label="Registrar despesa"
          disabled={!data || data.members.length !== 2 || blocked}
          onClick={() => open("expense")}
        >
          <TaskIcon name="plus" /> Despesa
        </button>
      </header>
      <FinanceNavigation
        view="household"
        month={month}
        onMonth={(next) => {
          setNotice(null);
          setMonth(next);
        }}
        disabled={blocked}
        onView={(next) => {
          setContext(next);
        }}
        tools={
          <button
            type="button"
            className="finance-icon-button"
            aria-label="Mais opções de finanças"
            title="Mais opções"
            disabled={blocked}
            onClick={() => setMoreOpen(true)}
          >
            <TaskIcon name="more" />
          </button>
        }
      />
      <TaskCardDialog
        open={active && moreOpen}
        title="Mais opções de finanças"
        onClose={() => setMoreOpen(false)}
        className="finance-operation-dialog"
      >
        <div className="finance-dialog-body finance-more-actions">
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              setContext("own");
            }}
          >
            <TaskIcon name="person" />{" "}
            {gateway.readPersonalFinance
              ? "Meu financeiro"
              : "Minha participação"}
          </button>
          {gateway.prepareSplitPreference && gateway.confirmSplitPreference && (
            <button
              type="button"
              disabled={!preference?.otherUserId}
              onClick={() => {
                setMoreOpen(false);
                setPreferenceOpen(true);
              }}
            >
              Minha divisão padrão
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onLegacy("parameters");
            }}
          >
            Contas e categorias
          </button>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onLegacy("transactions");
            }}
          >
            Histórico anterior
          </button>
        </div>
      </TaskCardDialog>
      {notice && !mode && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando finanças…</p>
      ) : !data ? (
        <button type="button" onClick={() => void reload()}>
          Tentar novamente
        </button>
      ) : (
        <>
          <section
            className="sharing-surface finance-household-summary"
            aria-label="Resumo da casa"
          >
            <div>
              <h3>
                {context === "own"
                  ? "Minha participação no mês"
                  : "Despesas da casa no mês"}
              </h3>
              <strong className="finance-month-total">
                {formatMinor(
                  context === "own" ? data.ownShareMinor : data.expenseMinor,
                )}
              </strong>
            </div>
            <div className="finance-balance-line">
              <div>
                <h3>Acerto acumulado</h3>
                <p>
                  <strong>
                    {formatMinor(ownCredit < 0n ? -ownCredit : ownCredit)}
                  </strong>{" "}
                  {ownCredit > 0n
                    ? "Você tem a receber."
                    : ownCredit < 0n
                      ? "Você tem a pagar."
                      : "Nenhum valor a acertar."}
                </p>
              </div>
              <button
                type="button"
                className="finance-text-action"
                onClick={() => open("balance")}
              >
                Ver acerto
              </button>
            </div>
            {data.members.length !== 2 && (
              <p>Convide o segundo membro da casa para dividir despesas.</p>
            )}
          </section>
          <section className="sharing-surface finance-ledger">
            <h3>Lançamentos</h3>
            {gateway.readFinanceHousehold && (
              <FinanceHouseholdFilters
                value={filters}
                categories={filterCategories}
                members={data.members}
                active={active}
                disabled={
                  busy || mode !== null || preferenceOpen || amendment !== null
                }
                onChange={setFilters}
              />
            )}
            {(filters.search ||
              filters.kind !== "all" ||
              filters.categoryId ||
              filters.payerUserId ||
              filters.status !== "all") && (
              <p role="status">Lista filtrada. Totais do mês preservados.</p>
            )}
            {entries.length === 0 ? (
              <p>Nenhum lançamento para o mês e os filtros selecionados.</p>
            ) : (
              <ul className="sharing-entries">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" onClick={() => open("detail", entry)}>
                      <span>
                        <strong>
                          {entry.reversalOfId ? "Estorno: " : ""}
                          {entry.description}
                        </strong>
                        <small>
                          {entry.occurredOn.split("-").reverse().join("/")} ·{" "}
                          {entry.kind === "settlement"
                            ? "Acerto"
                            : (entry.categoryName ?? "Sem categoria")}{" "}
                          · {name(entry.payerUserId)}
                          {entry.reversed ? " · Estornado" : ""}
                        </small>
                      </span>
                      <strong>
                        {entry.reversalOfId ? "− " : ""}
                        {formatMinor(entry.amountMinor)}
                      </strong>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {data.hasMore && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadMore()}
              >
                Carregar mais
              </button>
            )}
          </section>
          <details className="finance-help">
            <summary>Sobre os registros e a divisão</summary>
            <p>
              Sua parte nas despesas do mês: {formatMinor(data.ownShareMinor)}.
              O acerto considera todo o histórico compartilhado, incluindo
              pagamentos entre vocês.
            </p>
            <p>
              Registros manuais, sem transferência bancária pelo aplicativo. O
              histórico anterior continua separado.
            </p>
          </details>
        </>
      )}
      <TaskCardDialog
        open={active && mode !== null}
        title={
          proposal && !directSave
            ? "Revise antes de confirmar"
            : mode === "expense"
              ? "Nova despesa da casa"
              : mode === "settlement"
                ? "Registrar meu pagamento"
                : mode === "balance"
                  ? "Acerto entre vocês"
                  : "Detalhe do lançamento"
        }
        closeLabel="Fechar"
        busy={busy || uncertain}
        canClose={() => !inFlight.current && !uncertain}
        onClose={closeDialog}
        className="finance-operation-dialog"
      >
        {mode && data && (
          <div className="finance-dialog-body">
            {notice && (
              <p role="alert" className="notice">
                {notice}
              </p>
            )}
            {proposal && directSave ? (
              <FinanceSaveState
                busy={busy}
                uncertain={uncertain}
                onRetry={() => void confirm()}
              />
            ) : proposal ? (
              <section aria-label="Revisão da operação">
                <p>{proposal.review.description}</p>
                <dl>
                  <dt>Valor</dt>
                  <dd>{formatMinor(proposal.review.amountMinor)}</dd>
                  <dt>Data</dt>
                  <dd>
                    {proposal.review.occurredOn.split("-").reverse().join("/")}
                  </dd>
                  <dt>Visibilidade</dt>
                  <dd>Compartilhada com os dois membros da casa</dd>
                </dl>
                {proposal.review.shares.map((share) => (
                  <p key={share.userId}>
                    {name(share.userId)}: {formatMinor(share.amountMinor)}
                  </p>
                ))}
                {proposal.review.toUserId && (
                  <p>Destinatário: {name(proposal.review.toUserId)}</p>
                )}
                <p>
                  Categoria: {proposal.review.categoryName ?? "Sem categoria"}
                </p>
                <p>
                  Seu crédito acumulado:{" "}
                  {formatMinor(proposal.review.creditBeforeMinor)} →{" "}
                  {formatMinor(proposal.review.creditAfterMinor)}. Valor
                  negativo significa a pagar.
                </p>
                <p>
                  Esta operação registra informações. Nenhum dinheiro será
                  transferido pelo aplicativo.
                </p>
                <div className="sharing-actions">
                  <button
                    type="button"
                    disabled={busy || uncertain}
                    onClick={() => {
                      setProposal(null);
                      setNotice(null);
                    }}
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy}
                    onClick={() => void confirm()}
                  >
                    {busy
                      ? "Verificando…"
                      : uncertain
                        ? "Verificar confirmação"
                        : "Confirmar operação"}
                  </button>
                </div>
              </section>
            ) : mode === "balance" ? (
              <>
                <div className="finance-balance-value">
                  <p>
                    <strong>
                      {formatMinor(ownCredit < 0n ? -ownCredit : ownCredit)}
                    </strong>{" "}
                    {ownCredit > 0n
                      ? "a receber"
                      : ownCredit < 0n
                        ? "a pagar"
                        : "· Tudo acertado"}
                  </p>
                  <HelpTooltip label="Como o acerto é calculado">
                    Saldo de todo o histórico: pagamentos compartilhados menos
                    sua parte, incluindo acertos enviados e recebidos.
                  </HelpTooltip>
                </div>
                <div className="sharing-actions">
                  {ownCredit < 0n && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => open("settlement")}
                    >
                      Registrar meu pagamento
                    </button>
                  )}
                  {gateway.readFinanceHousehold && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((previous) => ({
                          ...previous,
                          kind: "settlement",
                          search: "",
                          categoryId: null,
                          payerUserId: null,
                          status: "all",
                        }));
                        closeDialog();
                      }}
                    >
                      Ver acertos do mês
                    </button>
                  )}
                </div>
              </>
            ) : mode === "detail" && selected ? (
              <>
                <p>
                  <strong>{selected.description}</strong>
                </p>
                <p>
                  {formatMinor(selected.amountMinor)} ·{" "}
                  {selected.kind === "expense" ? "Despesa" : "Acerto"}
                </p>
                <p>
                  Registrado por {name(selected.createdBy)} em{" "}
                  {selected.occurredOn.split("-").reverse().join("/")}.
                </p>
                {selected.toUserId && (
                  <p>Destinatário: {name(selected.toUserId)}</p>
                )}
                {selected.shares.map((share) => (
                  <p key={share.userId}>
                    {name(share.userId)}: {formatMinor(share.amountMinor)}
                  </p>
                ))}
                {gateway.prepareFinanceAmendment &&
                  gateway.confirmFinanceAmendment &&
                  gateway.readFinanceCashLink && (
                    <div className="sharing-actions">
                      {selected.kind === "expense" &&
                        !selected.reversed &&
                        !selected.reversalOfId &&
                        selected.createdBy === data.actorUserId && (
                          <button
                            type="button"
                            onClick={() => {
                              setMode(null);
                              setAmendment({
                                mode: "replace",
                                event: selected,
                                members: data.members,
                                categories: data.categories,
                              });
                            }}
                          >
                            Corrigir compra
                          </button>
                        )}
                      {!selected.reversalOfId &&
                        (selected.payerUserId === data.actorUserId ||
                          selected.toUserId === data.actorUserId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setMode(null);
                              setAmendment({
                                mode: "cash",
                                eventId: selected.id,
                              });
                            }}
                          >
                            Conta usada no pagamento
                          </button>
                        )}
                    </div>
                  )}
                {selected.reversed ? (
                  <p>
                    Este lançamento foi estornado. O original permanece no
                    histórico.
                  </p>
                ) : selected.reversalOfId ? (
                  <p>Este registro é um estorno.</p>
                ) : (
                  selected.createdBy === data.actorUserId && (
                    <form onSubmit={(e) => void submit(e)}>
                      <label>
                        Motivo do estorno
                        <textarea
                          name="reason"
                          defaultValue={draft.reason ?? ""}
                          required
                          maxLength={500}
                          disabled={busy}
                        />
                      </label>
                      <p>
                        O estorno corrige o registro e recalcula o acerto. Em
                        compras, compensa também o pagamento registrado na sua
                        conta, inclusive se ela estiver arquivada. Em acertos,
                        os movimentos de conta são mantidos até cada dono
                        conciliar sua própria ponta. Não devolve dinheiro.
                      </p>
                      <button type="submit" disabled={busy}>
                        Revisar estorno
                      </button>
                    </form>
                  )
                )}
              </>
            ) : (
              <form onSubmit={(e) => void submit(e)}>
                {mode === "settlement" ? (
                  <p>
                    Pagamento de você para {other?.displayName}. Faça a
                    transferência fora do aplicativo.
                  </p>
                ) : (
                  <>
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
                    <p>Pago por você · compartilhada com a casa.</p>
                  </>
                )}
                <label>
                  Valor (R$)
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
                <label>
                  Data
                  <input
                    name="date"
                    type="date"
                    required
                    max={todayInHousehold()}
                    defaultValue={draft.date ?? todayInHousehold()}
                    disabled={busy}
                  />
                </label>
                {mode === "expense" && (
                  <>
                    <FinanceCategoryField
                      gateway={gateway}
                      categories={data.categories}
                      value={draft.category ?? ""}
                      onChange={(id) =>
                        setDraft((previous) => ({ ...previous, category: id }))
                      }
                      active={active}
                      disabled={busy}
                      onCatalogChange={(categories) => {
                        setData((previous) =>
                          previous ? { ...previous, categories } : previous,
                        );
                        setFilterCategories((previous) => [
                          ...new Map(
                            [...previous, ...categories].map((c) => [c.id, c]),
                          ).values(),
                        ]);
                      }}
                      onPendingChange={(pending) => {
                        categoryPending.current = pending;
                        onPendingChange?.(pending);
                      }}
                    />
                    <label>
                      Divisão
                      <select
                        value={splitMethod}
                        onChange={(event) => {
                          setSplitMethod(event.target.value);
                          setDraft((previous) => {
                            const next = { ...previous };
                            data.members.forEach((m) => delete next[m.userId]);
                            return next;
                          });
                        }}
                        disabled={busy}
                      >
                        <option value="equal">Meio a meio</option>
                        <option value="percentage">Por percentual</option>
                        <option value="fixed">Por valores</option>
                      </select>
                    </label>
                    {splitMethod !== "equal" &&
                      data.members.map((member) => (
                        <label key={`${splitMethod}:${member.userId}`}>
                          {member.displayName} (
                          {splitMethod === "percentage" ? "%" : "R$"})
                          <input
                            name={member.userId}
                            inputMode="decimal"
                            required
                            disabled={busy}
                            defaultValue={
                              draft[member.userId] ??
                              (splitMethod === "percentage" ? "50" : "")
                            }
                          />
                        </label>
                      ))}
                  </>
                )}
                <button
                  type="submit"
                  className="primary-button"
                  disabled={busy}
                >
                  {busy ? "Salvando…" : "Salvar"}
                </button>
              </form>
            )}
          </div>
        )}
      </TaskCardDialog>
    </section>
  );
}

function percentBasisPoints(value: string) {
  if (!/^\d{1,3}([,.]\d{1,2})?$/.test(value.trim()))
    throw new RangeError("Invalid percentage");
  const [whole, decimals = ""] = value.trim().split(/[,.]/);
  return (BigInt(whole!) * 100n + BigInt(decimals.padEnd(2, "0"))).toString();
}
