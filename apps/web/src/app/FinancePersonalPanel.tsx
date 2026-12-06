import { FinanceSaveState } from "./FinanceSaveState.js";
import "../dialog-pattern.css";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  financeGatewayCommandSchema,
  type FinanceCommandProposal,
  type FinanceGatewayCommand,
  type PersonalFinanceEntry,
  type PersonalFinanceOverview,
  type PersonalFinanceQuery,
} from "@gabio/contracts";
import { parseBrlMinor } from "@gabio/domain";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { formatMinor } from "../lib/finance-format.js";
import "../finance-sharing.css";
import { FinanceCashPanel } from "./FinanceCashPanel.js";
import { TaskIcon } from "./TaskIcon.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import "../finance-revision.css";
import {
  exportPersonalFinanceMonth,
  downloadPersonalFinanceReport,
  PersonalFinanceReportError,
} from "../lib/finance-personal-export.js";

type Mode = "income" | "expense" | "account" | "detail" | null;
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bahia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const displayDate = (date: string) => date.split("-").reverse().join("/");

export function FinancePersonalPanel({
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
  navigation?: ReactNode;
  active?: boolean;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [query, setQuery] = useState<PersonalFinanceQuery>({
    month: initialMonth,
    offset: 0,
    kind: "all",
    search: "",
  });
  const [data, setData] = useState<PersonalFinanceOverview | null>(null);
  const [entries, setEntries] = useState<PersonalFinanceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [cashOpen, setCashOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [selected, setSelected] = useState<PersonalFinanceEntry | null>(null);
  const [directSave, setDirectSave] = useState(false);
  const [proposal, setProposal] = useState<FinanceCommandProposal | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const mounted = useRef(false),
    generation = useRef(0),
    inFlight = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const reload = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setData(null);
    setEntries([]);
    try {
      const next = await gateway.readPersonalFinance!({ ...query, offset: 0 });
      if (mounted.current && generation.current === current) {
        setData(next);
        setEntries(next.entries);
      }
    } catch {
      if (mounted.current && generation.current === current)
        setNotice("Não foi possível carregar seu financeiro. Tente novamente.");
    } finally {
      if (mounted.current && generation.current === current) setLoading(false);
    }
  }, [gateway, query]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [reload]);
  useEffect(() => {
    if (active && mode && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    if ((!active || !mode) && dialog.current?.open) dialog.current.close();
  }, [mode, active]);
  function close() {
    if (!inFlight.current && !uncertain) {
      setMode(null);
      setProposal(null);
      setSelected(null);
      setDraft({});
      setNotice(null);
    }
  }
  function open(next: Mode, entry: PersonalFinanceEntry | null = null) {
    if (inFlight.current) return;
    setMode(next);
    setSelected(entry);
    setProposal(null);
    setDraft({});
    setNotice(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !data || proposal) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para salvar.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setDraft(
      Object.fromEntries(
        [...form.entries()].map(([key, value]) => [key, String(value)]),
      ),
    );
    let command: FinanceGatewayCommand;
    try {
      const commandId = crypto.randomUUID();
      if (mode === "account")
        command = {
          commandId,
          type: "create_account",
          payload: {
            name: String(form.get("name")),
            accountType: "checking",
            currencyCode: "BRL",
            visibility: "private",
          },
        };
      else if (mode === "detail" && selected?.source === "personal")
        command = {
          commandId,
          type: "reverse_transaction",
          payload: {
            transactionId: selected.id,
            reason: String(form.get("reason")),
          },
        };
      else {
        const date = String(form.get("date"));
        if (date > today()) throw new Error("future date");
        command = {
          commandId,
          type: "create_transaction",
          payload: {
            accountId: String(form.get("account")),
            categoryId: String(form.get("category") ?? "") || null,
            direction: mode === "income" ? "income" : "expense",
            amountMinor: Number(parseBrlMinor(String(form.get("amount")))),
            currencyCode: "BRL",
            description: String(form.get("description")),
            occurredOn: date,
            visibility: "private",
          },
        };
      }
      command = financeGatewayCommandSchema.parse(command);
    } catch {
      setNotice(
        "Confira os campos. Use um valor positivo com até duas casas decimais e uma data até hoje.",
      );
      return;
    }
    const direct = command.type.startsWith("create_");
    setDirectSave(direct);
    inFlight.current = true;
    if (direct) onPendingChange?.(true);
    setBusy(true);
    setNotice(null);
    try {
      const next = await gateway.prepareFinanceCommand(command);
      if (
        next.commandId !== command.commandId ||
        next.review.operation !== command.type
      )
        throw new Error("Mismatched proposal");
      if (mounted.current) {
        setProposal(next);
        if (direct) await confirm(next, true);
      }
    } catch {
      if (direct) onPendingChange?.(false);
      if (mounted.current)
        setNotice(
          "Não foi possível preparar a operação. Confira os dados e tente novamente.",
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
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
      await gateway.confirmFinanceCommand({
        commandId: currentProposal.commandId,
        proposalId: currentProposal.proposalId,
        confirmationHash: currentProposal.commandHash,
      });
      if (!mounted.current) return;
      onPendingChange?.(false);
      setMode(null);
      setProposal(null);
      setUncertain(false);
      setDraft({});
      setSelected(null);
      await reload();
      if (mounted.current) setNotice("Operação pessoal registrada.");
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        setMode(null);
        setProposal(null);
        setUncertain(false);
        await reload();
        if (mounted.current)
          setNotice(
            "A revisão venceu ou os dados mudaram. Abra a operação e revise novamente.",
          );
      } else {
        setUncertain(true);
        setNotice(
          "O resultado ainda não foi verificado. Verifique a mesma confirmação para evitar duplicidade.",
        );
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function loadMore() {
    if (!data || inFlight.current) return;
    const current = generation.current;
    inFlight.current = true;
    setBusy(true);
    try {
      const next = await gateway.readPersonalFinance!({
        ...query,
        offset: entries.length,
      });
      if (!mounted.current || current !== generation.current) return;
      if (next.snapshotToken !== data.snapshotToken) {
        await reload();
        setNotice("O histórico mudou. A lista foi atualizada.");
      } else {
        setData(next);
        setEntries((previous) => [...previous, ...next.entries]);
      }
    } catch {
      if (mounted.current && current === generation.current)
        setNotice("Não foi possível carregar mais registros.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const categories =
    data?.categories.filter(
      (category) => category.kind === "both" || category.kind === mode,
    ) ?? [];
  async function exportMonth() {
    if (inFlight.current) return;
    const current = generation.current;
    inFlight.current = true;
    setBusy(true);
    setNotice("Preparando relatório do mês…");
    try {
      const report = await exportPersonalFinanceMonth(query.month, (request) =>
        !mounted.current || current !== generation.current
          ? Promise.reject(new Error("Export cancelled"))
          : gateway.readPersonalFinance!(request),
      );
      if (!mounted.current || current !== generation.current) return;
      downloadPersonalFinanceReport(report);
      setNotice(
        "Relatório mensal exportado. O arquivo contém seus dados privados; compartilhe apenas se desejar.",
      );
    } catch (error) {
      if (mounted.current && current === generation.current)
        setNotice(
          error instanceof PersonalFinanceReportError
            ? error.message
            : "Não foi possível exportar o relatório. Tente novamente.",
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (cashOpen && gateway.readFinanceCash)
    return (
      <FinanceCashPanel
        gateway={gateway}
        month={query.month}
        active={active}
        onPendingChange={onPendingChange}
        onBack={() => {
          setCashOpen(false);
          void reload();
        }}
      />
    );
  return (
    <section className="sharing-panel" aria-labelledby="personal-title">
      <header className="section-heading">
        <h2 id="personal-title">Meu financeiro</h2>
        <button
          type="button"
          className="finance-icon-button"
          aria-label="Mais opções do meu financeiro"
          disabled={busy || uncertain || mode !== null}
          onClick={() => setMoreOpen(true)}
        >
          <TaskIcon name="more" />
        </button>
      </header>
      <div className="finance-view-toolbar">
        <nav className="sharing-context" aria-label="Visão financeira">
          <button
            type="button"
            aria-pressed={false}
            disabled={busy || uncertain || mode !== null}
            onClick={() => onHouse(query.month)}
          >
            <TaskIcon name="home" /> Casa
          </button>
          <button type="button" aria-pressed={true}>
            <TaskIcon name="person" /> Meu financeiro
          </button>
        </nav>
        <label className="sharing-month">
          Mês
          <input
            type="month"
            value={query.month}
            disabled={busy || mode !== null}
            onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                setNotice(null);
                setQuery({ ...query, month: event.target.value, offset: 0 });
              }
            }}
          />
        </label>
      </div>
      <TaskCardDialog
        open={active && moreOpen}
        title="Opções do meu financeiro"
        onClose={() => setMoreOpen(false)}
        className="finance-operation-dialog"
      >
        <div className="finance-dialog-body finance-more-actions">
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onLegacy();
            }}
          >
            Contas e categorias
          </button>
          {gateway.readFinanceCash && (
            <button
              type="button"
              disabled={busy || uncertain}
              onClick={() => {
                setMoreOpen(false);
                setCashOpen(true);
              }}
            >
              Movimentos das minhas contas
            </button>
          )}
          <button
            type="button"
            disabled={busy || uncertain}
            onClick={() => {
              setMoreOpen(false);
              void exportMonth();
            }}
          >
            Exportar mês em JSON
          </button>
        </div>
      </TaskCardDialog>
      {notice && !mode && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando seu financeiro…</p>
      ) : !data ? (
        <button type="button" onClick={() => void reload()}>
          Tentar novamente
        </button>
      ) : (
        <>
          <div className="sharing-summary personal-summary finance-personal-compact sharing-surface">
            <section className="sharing-surface">
              <div className="finance-card-heading">
                <h3>Minhas receitas</h3>
                <button
                  type="button"
                  className="finance-icon-button"
                  aria-haspopup="dialog"
                  aria-label={
                    data.accounts.length
                      ? "Registrar receita"
                      : "Criar conta privada"
                  }
                  title={
                    data.accounts.length
                      ? "Registrar receita"
                      : "Criar conta privada"
                  }
                  disabled={busy || mode !== null}
                  onClick={() =>
                    open(data.accounts.length ? "income" : "account")
                  }
                >
                  <TaskIcon name="plus" />
                </button>
              </div>
              <p className="sharing-total">{formatMinor(data.incomeMinor)}</p>
            </section>
            <section className="sharing-surface">
              <h3>Minhas despesas</h3>
              <p className="sharing-total">{formatMinor(data.expenseMinor)}</p>
              <p>Pessoais: {formatMinor(data.privateExpenseMinor)}</p>
              <p>Minha parte na casa: {formatMinor(data.sharedExpenseMinor)}</p>
            </section>
            <section className="sharing-surface">
              <h3>Meu resultado do mês</h3>
              <p className="sharing-total">{formatMinor(data.resultMinor)}</p>
              <p>
                Receitas menos despesas pessoais e sua parte na casa. Não
                representa saldo bancário.
              </p>
            </section>
          </div>
          <p>
            Totais do mês até hoje. Acertos ficam separados e não entram como
            receita ou despesa.
          </p>
          <section className="sharing-surface">
            <div className="section-heading">
              <h3>Meus lançamentos</h3>
              <div className="finance-tool-actions">
                <button
                  type="button"
                  className="finance-icon-button"
                  aria-label="Buscar e filtrar meus lançamentos"
                  disabled={busy || mode !== null}
                  onClick={() => setToolsOpen(true)}
                >
                  <TaskIcon name="filter" />
                </button>
                <button
                  type="button"
                  className="finance-icon-button"
                  aria-label={
                    data.accounts.length
                      ? "Registrar despesa pessoal"
                      : "Adicionar conta privada"
                  }
                  disabled={busy || mode !== null}
                  onClick={() =>
                    open(data.accounts.length ? "expense" : "account")
                  }
                >
                  <TaskIcon name="plus" />
                </button>
              </div>
            </div>
            {(query.search || query.kind !== "all") && (
              <div className="finance-filter-chips">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setQuery({ ...query, offset: 0, kind: "all", search: "" })
                  }
                >
                  Limpar filtros{query.search ? ": " + query.search : ""}
                </button>
              </div>
            )}
            <TaskCardDialog
              open={active && toolsOpen}
              title="Filtrar meus lançamentos"
              onClose={() => setToolsOpen(false)}
              className="finance-operation-dialog"
            >
              <div className="finance-dialog-body">
                <form
                  className="personal-filters"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    setNotice(null);
                    setToolsOpen(false);
                    setQuery({
                      ...query,
                      kind: String(
                        form.get("kind"),
                      ) as PersonalFinanceQuery["kind"],
                      search: String(form.get("search")).trim(),
                      offset: 0,
                    });
                  }}
                >
                  <label>
                    Tipo
                    <select
                      name="kind"
                      defaultValue={query.kind}
                      disabled={busy}
                    >
                      <option value="all">Todos</option>
                      <option value="income">Receitas</option>
                      <option value="expense">Despesas</option>
                    </select>
                  </label>
                  <label>
                    Buscar descrição
                    <input
                      name="search"
                      maxLength={120}
                      defaultValue={query.search}
                      disabled={busy}
                    />
                  </label>
                  <button type="submit" disabled={busy}>
                    Filtrar lista
                  </button>
                </form>
                <p>
                  Os filtros alteram a lista; os totais continuam considerando o
                  mês inteiro até hoje.
                </p>
              </div>
            </TaskCardDialog>
            {entries.length === 0 ? (
              <p>Nenhum lançamento para este período e filtros.</p>
            ) : (
              <ul className="sharing-entries">
                {entries.map((entry) => (
                  <li key={`${entry.source}:${entry.id}`}>
                    <button type="button" onClick={() => open("detail", entry)}>
                      <span>
                        <strong>
                          {entry.reversalOfId ? "Estorno: " : ""}
                          {entry.description}
                        </strong>
                        <small>
                          {displayDate(entry.occurredOn)} ·{" "}
                          {entry.source === "shared"
                            ? "Minha parte na casa"
                            : "Pessoal"}{" "}
                          · {entry.categoryName ?? "Sem categoria"}
                          {entry.reversed ? " · Estornado" : ""}
                        </small>
                      </span>
                      <strong>{formatMinor(entry.effectMinor)}</strong>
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
        </>
      )}
      <dialog
        ref={dialog}
        className={`sharing-dialog${mode === "detail" && !proposal ? " finance-detail-dialog" : ""}`}
        aria-labelledby="personal-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => {
          if (active && !busy && !uncertain) setMode(null);
        }}
      >
        {mode && data && (
          <>
            <header className="section-heading">
              <h3 id="personal-dialog-title">
                {proposal && !directSave
                  ? "Revise antes de confirmar"
                  : mode === "income"
                    ? "Nova receita pessoal"
                    : mode === "expense"
                      ? "Nova despesa pessoal"
                      : mode === "account"
                        ? "Criar conta privada"
                        : "Detalhe do lançamento"}
              </h3>
              <button
                type="button"
                disabled={busy || uncertain}
                onClick={close}
                aria-label="Fechar"
              >
                ×
              </button>
            </header>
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
              <section aria-label="Revisão da operação pessoal">
                <p>
                  {proposal.review.description ??
                    proposal.review.targetName ??
                    proposal.review.accountName ??
                    "Criação de conta privada"}
                </p>
                <dl>
                  <dt>Visibilidade</dt>
                  <dd>Privada, acessível somente por você</dd>
                  {proposal.review.amountMinor && (
                    <>
                      <dt>Valor</dt>
                      <dd>{formatMinor(proposal.review.amountMinor)}</dd>
                    </>
                  )}
                  {proposal.review.direction && (
                    <>
                      <dt>Tipo</dt>
                      <dd>
                        {proposal.review.direction === "income"
                          ? "Receita"
                          : "Despesa"}
                      </dd>
                    </>
                  )}
                  {proposal.review.date && (
                    <>
                      <dt>Data</dt>
                      <dd>{displayDate(proposal.review.date)}</dd>
                    </>
                  )}
                  {(proposal.review.accountName ||
                    proposal.review.originalAccountName) && (
                    <>
                      <dt>Conta</dt>
                      <dd>
                        {proposal.review.accountName ??
                          proposal.review.originalAccountName}
                      </dd>
                    </>
                  )}
                  <dt>Categoria</dt>
                  <dd>{proposal.review.categoryName ?? "Sem categoria"}</dd>
                  {proposal.review.originalAmountMinor && (
                    <>
                      <dt>Valor a estornar</dt>
                      <dd>
                        {formatMinor(proposal.review.originalAmountMinor)}
                      </dd>
                    </>
                  )}
                  {proposal.review.originalDirection && (
                    <>
                      <dt>Tipo original</dt>
                      <dd>
                        {proposal.review.originalDirection === "income"
                          ? "Receita"
                          : "Despesa"}
                      </dd>
                    </>
                  )}
                  {proposal.review.originalDate && (
                    <>
                      <dt>Data original</dt>
                      <dd>{displayDate(proposal.review.originalDate)}</dd>
                    </>
                  )}
                </dl>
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
            ) : mode === "detail" && selected ? (
              <>
                <p>
                  <strong>{selected.description}</strong>
                </p>
                <p>
                  {formatMinor(selected.effectMinor)} ·{" "}
                  {selected.kind === "income" ? "Receita" : "Despesa"}
                </p>
                <p>Data do efeito: {displayDate(selected.occurredOn)}</p>
                <p>Categoria: {selected.categoryName ?? "Sem categoria"}</p>
                {selected.source === "shared" ? (
                  <>
                    <p>
                      Este valor é somente sua participação na compra
                      compartilhada.
                    </p>
                    <button type="button" onClick={() => onHouse(query.month)}>
                      Gerenciar na Casa
                    </button>
                  </>
                ) : (
                  <>
                    <p>Conta: {selected.accountName}</p>
                    <p>Somente você pode acessar este registro pessoal.</p>
                    {selected.recordedOn !== selected.occurredOn && (
                      <p>
                        Data original do registro:{" "}
                        {displayDate(selected.recordedOn)}
                      </p>
                    )}
                    {selected.reversed || selected.reversalOfId ? (
                      <p>
                        Registro estornado ou de estorno; o histórico foi
                        preservado.
                      </p>
                    ) : (
                      <form onSubmit={(event) => void submit(event)}>
                        <label>
                          Motivo do estorno
                          <textarea
                            name="reason"
                            required
                            maxLength={500}
                            defaultValue={draft.reason ?? ""}
                            disabled={busy}
                          />
                        </label>
                        <button type="submit" disabled={busy}>
                          Revisar estorno
                        </button>
                      </form>
                    )}
                  </>
                )}
              </>
            ) : (
              <form onSubmit={(event) => void submit(event)}>
                {mode === "account" ? (
                  <label>
                    Nome da conta
                    <input
                      name="name"
                      required
                      maxLength={120}
                      defaultValue={draft.name ?? ""}
                      disabled={busy}
                    />
                  </label>
                ) : (
                  <>
                    <p>
                      Este registro será privado. Não use este formulário para
                      compras compartilhadas.
                    </p>
                    <label>
                      Descrição
                      <input
                        name="description"
                        required
                        maxLength={500}
                        defaultValue={draft.description ?? ""}
                        disabled={busy}
                      />
                    </label>
                    <label>
                      Valor (R$)
                      <input
                        name="amount"
                        inputMode="decimal"
                        required
                        maxLength={12}
                        pattern="[0-9]+([,.][0-9]{1,2})?"
                        defaultValue={draft.amount ?? ""}
                        disabled={busy}
                      />
                    </label>
                    <label>
                      Data
                      <input
                        name="date"
                        type="date"
                        required
                        max={today()}
                        defaultValue={draft.date ?? today()}
                        disabled={busy}
                      />
                    </label>
                    <label>
                      Conta privada
                      <select
                        name="account"
                        required
                        defaultValue={draft.account ?? ""}
                        disabled={busy}
                      >
                        <option value="" disabled>
                          Selecione uma conta
                        </option>
                        {data.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Categoria
                      <select
                        name="category"
                        defaultValue={draft.category ?? ""}
                        disabled={busy}
                      >
                        <option value="">Sem categoria</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </label>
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
          </>
        )}
      </dialog>
    </section>
  );
}
