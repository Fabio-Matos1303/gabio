import { FinanceSaveState } from "./FinanceSaveState.js";
import {
  emptyTransactionDraft,
  FinanceTransactionFields,
} from "./FinanceTransactionFields.js";
import { FinanceImportDialog } from "./FinanceImportDialog.js";
import { TaskCardDialog, DialogCloseButton } from "./TaskCardDialog.js";
import { TaskIcon } from "./TaskIcon.js";
import "../task-creation.css";
import "../finance-workspace.css";
import { FinanceSharingPanel } from "./FinanceSharingPanel.js";
import {
  financeGatewayCommandSchema,
  financeCommandReceiptSchema,
  type FinanceCommandProposal,
  type FinanceGatewayCommand,
} from "@gabio/contracts";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  GatewayError,
  type AppGateway,
  type FinanceSnapshot,
} from "../lib/app-gateway.js";
import { downloadFinanceExport } from "../lib/finance-export.js";
import {
  formatMinor,
  monthKeyInHouseholdTimezone,
} from "../lib/finance-format.js";
export {
  formatMinor,
  monthKeyInHouseholdTimezone,
} from "../lib/finance-format.js";

type Notice = { kind: "success" | "error"; text: string } | null;
type FinanceArea =
  "overview" | "transactions" | "parameters" | "planning" | "shared";
const empty: FinanceSnapshot = {
  accounts: [],
  categories: [],
  transactions: [],
  budgets: [],
  recurrences: [],
};
const cents = (value: FormDataEntryValue | null) =>
  Math.round(Number(String(value).replace(",", ".")) * 100);
const reviewLabels: Record<string, string> = {
  operation: "Operação",
  description: "Descrição",
  accountName: "Conta",
  categoryName: "Categoria",
  direction: "Tipo",
  amountMinor: "Valor",
  date: "Data",
  visibility: "Visibilidade",
  installmentCount: "Parcelas",
  targetId: "Identificador do recurso",
  targetType: "Tipo de recurso",
  targetName: "Recurso afetado",
  originalAccountName: "Conta original",
  originalDirection: "Tipo original",
  originalAmountMinor: "Valor original",
  originalDate: "Data original",
};
const accountTypeLabels: Record<string, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
  credit_card: "Cartão",
  other: "Outra",
};
const categoryKindLabels: Record<string, string> = {
  income: "Receita",
  expense: "Despesa",
  both: "Receita e despesa",
};

export function FinancePanel({
  gateway,
  active = true,
}: {
  gateway: AppGateway;
  active?: boolean;
}) {
  const [data, setData] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const sharingEnabled = Boolean(
    gateway.readFinanceSharing &&
    gateway.prepareFinanceSharing &&
    gateway.confirmFinanceSharing,
  );
  const [area, setArea] = useState<FinanceArea>(
    sharingEnabled ? "shared" : "overview",
  );
  const [mode, setMode] = useState("transaction");
  const [editorOpen, setEditorOpen] = useState(false);
  const entryFormRef = useRef<HTMLFormElement>(null);
  const categoryNameRef = useRef<HTMLInputElement>(null);
  const returningToEntry = useRef(false);
  const [entryDraft, setEntryDraft] = useState(emptyTransactionDraft);
  const [dialogEpoch, setDialogEpoch] = useState(0);
  const [categoryName, setCategoryName] = useState("");
  const [entryCategoryId, setEntryCategoryId] = useState("");
  const [categoryCreation, setCategoryCreation] = useState<{
    kind: "income" | "expense";
    visibility: "household" | "private";
  } | null>(null);
  const [editTarget, setEditTarget] = useState<{
    id: string;
    version: number;
    name: string;
    kind: "account" | "category" | "reversal";
  } | null>(null);
  const editorTitles: Record<string, string> = {
    account: "Nova conta",
    category: "Nova categoria",
    transaction: "Novo lançamento",
    budget: "Novo orçamento",
    recurrence: "Nova recorrência",
    installment: "Novo parcelamento",
  };
  function openEditor(nextMode: string) {
    setMode(nextMode);
    setEntryDraft({ ...emptyTransactionDraft });
    setCategoryName("");
    setEntryCategoryId("");
    setCategoryCreation(null);
    setEditTarget(null);
    setEditorOpen(true);
    setNotice(null);
  }
  const [directSave, setDirectSave] = useState(false);
  const [proposal, setProposal] = useState<FinanceCommandProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    if (!active) setExportOpen(false);
  }, [active]);
  useEffect(() => {
    if (!active || !editorOpen || proposal) return;
    if (categoryCreation) categoryNameRef.current?.focus();
    else if (returningToEntry.current) {
      entryFormRef.current
        ?.querySelector<HTMLSelectElement>('select[name="categoryId"]')
        ?.focus();
      returningToEntry.current = false;
    }
  }, [active, editorOpen, proposal, categoryCreation]);
  const inFlight = useRef(false);
  const pendingConfirmation = useRef(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await gateway.loadFinance());
    } catch {
      setNotice({
        kind: "error",
        text: "Não foi possível carregar os dados financeiros.",
      });
    } finally {
      setLoading(false);
    }
  }, [gateway]);
  useEffect(() => {
    if (active && area !== "shared") void reload();
  }, [reload, area, active]);

  const reversedTransactionIds = useMemo(
    () =>
      new Set(
        data.transactions.flatMap((item) =>
          item.reversalOfId ? [item.reversalOfId] : [],
        ),
      ),
    [data.transactions],
  );
  const activeAccounts = useMemo(
    () => data.accounts.filter((account) => !account.isArchived),
    [data.accounts],
  );
  const activeCategories = useMemo(
    () => data.categories.filter((category) => !category.isArchived),
    [data.categories],
  );
  const monthKey = monthKeyInHouseholdTimezone(new Date());
  const currentMonthTransactions = useMemo(
    () =>
      data.transactions.filter(
        (item) =>
          item.occurredOn.startsWith(monthKey) &&
          (item.status !== "reversed" || reversedTransactionIds.has(item.id)),
      ),
    [data.transactions, monthKey, reversedTransactionIds],
  );
  const transactionsById = useMemo(
    () => new Map(data.transactions.map((item) => [item.id, item])),
    [data.transactions],
  );
  const monthIncome = useMemo(
    () =>
      currentMonthTransactions.reduce((total, item) => {
        const original = item.reversalOfId
          ? transactionsById.get(item.reversalOfId)
          : null;
        if (original?.direction === "income")
          return total - BigInt(item.amountMinor);
        if (!item.reversalOfId && item.direction === "income")
          return total + BigInt(item.amountMinor);
        return total;
      }, 0n),
    [currentMonthTransactions, transactionsById],
  );
  const monthExpense = useMemo(
    () =>
      currentMonthTransactions.reduce((total, item) => {
        const original = item.reversalOfId
          ? transactionsById.get(item.reversalOfId)
          : null;
        if (original?.direction === "expense")
          return total - BigInt(item.amountMinor);
        if (!item.reversalOfId && item.direction === "expense")
          return total + BigInt(item.amountMinor);
        return total;
      }, 0n),
    [currentMonthTransactions, transactionsById],
  );
  const categorySpending = useMemo(() => {
    const totals = new Map<string, { name: string; amount: bigint }>();
    currentMonthTransactions.forEach((item) => {
      const original = item.reversalOfId
        ? transactionsById.get(item.reversalOfId)
        : null;
      if ((original?.direction ?? item.direction) !== "expense") return;
      const categoryId = original?.categoryId ?? item.categoryId;
      const key = categoryId ?? "uncategorized";
      const name =
        data.categories.find((category) => category.id === categoryId)?.name ??
        "Sem categoria";
      const effect = item.reversalOfId
        ? -BigInt(item.amountMinor)
        : BigInt(item.amountMinor);
      totals.set(key, {
        name,
        amount: (totals.get(key)?.amount ?? 0n) + effect,
      });
    });
    return [...totals.entries()]
      .map(([id, value]) => ({ id, ...value }))
      .sort((left, right) =>
        left.amount === right.amount ? 0 : left.amount > right.amount ? -1 : 1,
      )
      .slice(0, 5);
  }, [currentMonthTransactions, data.categories, transactionsById]);
  const uncategorizedCount = currentMonthTransactions.filter(
    (item) => !item.reversalOfId && item.categoryId === null,
  ).length;
  const recentTransactions = data.transactions
    .filter(
      (item) =>
        item.status !== "reversed" || reversedTransactionIds.has(item.id),
    )
    .slice(0, 5);

  async function prepare(command: FinanceGatewayCommand) {
    if (inFlight.current || pendingConfirmation.current || proposal) return;
    if (!navigator.onLine) {
      setNotice({
        kind: "error",
        text: "Conecte-se à internet para salvar.",
      });
      return;
    }
    const direct =
      command.type.startsWith("create_") ||
      command.type.startsWith("update_") ||
      command.type === "set_budget";
    setDirectSave(direct);
    inFlight.current = true;
    if (direct) pendingConfirmation.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const next = await gateway.prepareFinanceCommand(
        financeGatewayCommandSchema.parse(command),
      );
      if (
        next.commandId !== command.commandId ||
        next.review.operation !== command.type
      )
        throw new Error("Mismatched proposal");
      setProposal(next);
      if (direct) await confirm(next, true);
    } catch {
      if (direct) pendingConfirmation.current = false;
      setNotice({
        kind: "error",
        text: "Não foi possível preparar a operação.",
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (editTarget) {
      const target = editTarget;
      await prepare(
        target.kind === "reversal"
          ? {
              commandId: crypto.randomUUID(),
              type: "reverse_transaction",
              payload: {
                transactionId: target.id,
                reason: String(form.get("reason")).trim(),
              },
            }
          : target.kind === "account"
            ? {
                commandId: crypto.randomUUID(),
                type: "update_account",
                payload: {
                  accountId: target.id,
                  expectedVersion: target.version,
                  name: String(form.get("name")).trim(),
                },
              }
            : {
                commandId: crypto.randomUUID(),
                type: "update_category",
                payload: {
                  categoryId: target.id,
                  expectedVersion: target.version,
                  name: String(form.get("name")).trim(),
                },
              },
      );
      return;
    }
    const commandId = crypto.randomUUID();
    const visibility = String(form.get("visibility") ?? "household") as
      "household" | "private";
    const accountId = String(form.get("accountId") ?? "");
    const categoryId = String(form.get("categoryId") ?? "") || null;
    let command: FinanceGatewayCommand;
    if (mode === "account")
      command = {
        commandId,
        type: "create_account",
        payload: {
          name: String(form.get("name")),
          accountType: String(form.get("accountType")) as "cash",
          currencyCode: "BRL",
          visibility,
        },
      };
    else if (mode === "category")
      command = {
        commandId,
        type: "create_category",
        payload: {
          name: String(form.get("name")),
          kind: String(form.get("kind")) as "both",
          visibility,
        },
      };
    else if (mode === "budget")
      command = {
        commandId,
        type: "set_budget",
        payload: {
          categoryId: String(categoryId),
          month: `${String(form.get("month"))}-01`,
          amountMinor: cents(form.get("amount")),
          currencyCode: "BRL",
          visibility,
        },
      };
    else if (mode === "recurrence")
      command = {
        commandId,
        type: "create_recurrence",
        payload: {
          accountId,
          categoryId,
          direction: String(form.get("direction")) as "expense",
          amountMinor: cents(form.get("amount")),
          currencyCode: "BRL",
          description: String(form.get("description")),
          frequency: String(form.get("frequency")) as "monthly",
          nextDueOn: String(form.get("date")),
          visibility,
        },
      };
    else if (mode === "installment")
      command = {
        commandId,
        type: "create_installment_plan",
        payload: {
          accountId,
          categoryId,
          description: String(form.get("description")),
          totalAmountMinor: cents(form.get("amount")),
          installmentCount: Number(form.get("installmentCount")),
          currencyCode: "BRL",
          firstDueOn: String(form.get("date")),
          visibility,
        },
      };
    else
      command = {
        commandId,
        type: "create_transaction",
        payload: {
          accountId,
          categoryId,
          direction: String(form.get("direction")) as "expense",
          amountMinor: cents(form.get("amount")),
          currencyCode: "BRL",
          description: String(form.get("description")),
          occurredOn: String(form.get("date")),
          visibility,
        },
      };
    await prepare(command);
  }

  async function confirm(currentProposal = proposal, lockHeld = false) {
    if (!currentProposal || (inFlight.current && !lockHeld)) return;
    inFlight.current = true;
    pendingConfirmation.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const receipt = await gateway.confirmFinanceCommand({
        commandId: currentProposal.commandId,
        proposalId: currentProposal.proposalId,
        confirmationHash: currentProposal.commandHash,
      });
      if (categoryCreation) {
        const checked = financeCommandReceiptSchema.parse(receipt);
        if (
          checked.commandId !== currentProposal.commandId ||
          checked.commandHash !== currentProposal.commandHash ||
          checked.affectedIds.length !== 1
        ) {
          throw new Error(
            "Category receipt does not match the reviewed operation",
          );
        }
        setEntryCategoryId(checked.affectedIds[0]!);
        pendingConfirmation.current = false;
        setUncertain(false);
        setProposal(null);
        setCategoryCreation(null);
        setNotice({
          kind: "success",
          text:
            mode === "transaction"
              ? "Categoria criada e selecionada. Continue o lançamento."
              : "Categoria criada e selecionada. Continue o planejamento.",
        });
        await reload();
        return;
      }
      pendingConfirmation.current = false;
      setUncertain(false);
      setProposal(null);
      setEditorOpen(false);
      setEditTarget(null);
      setNotice({ kind: "success", text: "Operação financeira confirmada." });
      await reload();
    } catch (error) {
      if (error instanceof GatewayError && error.kind === "conflict") {
        pendingConfirmation.current = false;
        setUncertain(false);
        setProposal(null);
        if (!categoryCreation) setEditorOpen(false);
        setEditTarget(null);
        await reload();
        setNotice({
          kind: "error",
          text: "Os dados mudaram ou a revisão venceu. Revise novamente.",
        });
      } else {
        setUncertain(true);
        setNotice({
          kind: "error",
          text: "O resultado ainda não foi verificado. Verifique o salvamento antes de iniciar outra operação.",
        });
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const exportRows = data.transactions.map((item) => ({
    date: item.occurredOn,
    description: item.description,
    account:
      data.accounts.find((a) => a.id === item.accountId)?.name ?? "Conta",
    category:
      data.categories.find((c) => c.id === item.categoryId)?.name ?? null,
    direction: item.direction,
    amountMinor: BigInt(item.amountMinor),
    currencyCode: item.currencyCode,
    visibility: item.visibility,
    status: item.status,
  }));
  function changeArea(nextArea: FinanceArea) {
    setArea(nextArea);
    setMode(
      nextArea === "overview" || nextArea === "transactions"
        ? "transaction"
        : nextArea === "parameters"
          ? "account"
          : "budget",
    );
    setNotice(null);
  }

  function renameAccount(id: string, version: number, name: string) {
    setEditTarget({ id, version, name, kind: "account" });
    setEditorOpen(true);
  }
  function renameCategory(id: string, version: number, name: string) {
    setEditTarget({ id, version, name, kind: "category" });
    setEditorOpen(true);
  }
  const navigation = (
    <nav className="finance-workspace-nav" aria-label="Seções financeiras">
      {(
        [
          ...(sharingEnabled ? [["shared", "Finanças"]] : []),
          ["overview", "Resumo de contas"],
          ["transactions", "Lançamentos"],
          ["parameters", "Cadastros"],
          ["planning", "Planejamento"],
        ] as [FinanceArea, string][]
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={area === value}
          disabled={
            busy ||
            uncertain ||
            confirmationPending ||
            proposal !== null ||
            importOpen ||
            exportOpen
          }
          onClick={() => changeArea(value)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
  const addButton = (value: string) => (
    <button
      type="button"
      className="finance-icon-button"
      aria-label={editorTitles[value]}
      title={editorTitles[value]}
      disabled={busy || loading}
      onClick={() => openEditor(value)}
    >
      <TaskIcon name="plus" />
    </button>
  );

  if (
    !active &&
    !confirmationPending &&
    !pendingConfirmation.current &&
    !importOpen &&
    !editorOpen
  )
    return null;
  if (area === "shared")
    return (
      <div className="finance-workspace" hidden={!active}>
        <FinanceSharingPanel
          gateway={gateway}
          navigation={navigation}
          active={active}
          onPendingChange={setConfirmationPending}
          onLegacy={() => changeArea("parameters")}
        />
      </div>
    );

  return (
    <section
      hidden={!active}
      className="finance-section finance-workspace"
      id="financas"
      aria-labelledby="finance-title"
    >
      <div className="section-heading finance-page-heading">
        <div>
          <h2 id="finance-title">Finanças</h2>
        </div>
        {area === "overview" && (
          <button
            type="button"
            className="primary-button finance-primary-action"
            aria-label="Novo lançamento"
            aria-haspopup="dialog"
            disabled={busy || loading || uncertain || importOpen || exportOpen}
            onClick={() => {
              changeArea("transactions");
              openEditor("transaction");
            }}
          >
            <TaskIcon name="plus" /> Lançamento
          </button>
        )}
      </div>
      {navigation}
      {notice && !editorOpen && !proposal && (
        <p
          className={`notice ${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}
      {area === "overview" && (
        <section className="finance-overview" aria-label="Resumo financeiro">
          <div className="finance-overview-heading">
            <div>
              <h3>Resumo das contas</h3>
              <p className="finance-scope-note">
                Lançamentos das contas cadastradas. Consulte as compras da casa
                em Finanças e os pagamentos vinculados em Meu financeiro →
                Movimentos.
              </p>
            </div>
          </div>
          <div className="finance-summary-grid">
            <article>
              <span>Entradas do mês</span>
              <strong className="income">{formatMinor(monthIncome)}</strong>
            </article>
            <article>
              <span>Saídas do mês</span>
              <strong className="expense">{formatMinor(monthExpense)}</strong>
            </article>
            <article>
              <span>Resultado do mês</span>
              <strong
                className={
                  monthIncome - monthExpense >= 0n ? "income" : "expense"
                }
              >
                {formatMinor(monthIncome - monthExpense)}
              </strong>
            </article>
          </div>
          <div className="finance-overview-columns">
            <article className="finance-breakdown-card">
              <div className="overview-card-heading">
                <div>
                  <p className="eyebrow">Resumo calculado</p>
                  <h3>Gastos por categoria</h3>
                </div>
                <span>{currentMonthTransactions.length} lançamentos</span>
              </div>
              {categorySpending.length === 0 ? (
                <p className="muted">
                  Registre despesas para visualizar a distribuição do mês.
                </p>
              ) : (
                <div className="category-breakdown">
                  {categorySpending.map(({ id, name, amount }) => {
                    const positiveAmount = amount > 0n ? amount : 0n;
                    const positiveTotal = monthExpense > 0n ? monthExpense : 1n;
                    const percentage =
                      Number((positiveAmount * 10_000n) / positiveTotal) / 100;
                    return (
                      <div key={id}>
                        <div>
                          <span>{name}</span>
                          <strong>{formatMinor(amount)}</strong>
                        </div>
                        <progress value={percentage} max={100}>
                          {percentage}%
                        </progress>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
            <article className="finance-attention-card">
              <p className="eyebrow">Itens para revisar</p>
              <h3>Pendências</h3>
              <button type="button" onClick={() => changeArea("transactions")}>
                <span>Lançamentos sem categoria</span>
                <strong>{uncategorizedCount}</strong>
              </button>
              <button type="button" onClick={() => changeArea("planning")}>
                <span>Recorrências cadastradas</span>
                <strong>{data.recurrences.length}</strong>
              </button>
              <button type="button" onClick={() => changeArea("parameters")}>
                <span>Contas ativas</span>
                <strong>{activeAccounts.length}</strong>
              </button>
            </article>
          </div>
          <article className="recent-finance-card">
            <div className="overview-card-heading">
              <div>
                <p className="eyebrow">Movimentações</p>
                <h3>Lançamentos recentes</h3>
              </div>
              <button type="button" onClick={() => changeArea("transactions")}>
                Ver todos
              </button>
            </div>
            {recentTransactions.length === 0 ? (
              <p className="muted">Nenhum lançamento visível.</p>
            ) : (
              <div className="overview-transaction-list">
                {recentTransactions.map((item) => (
                  <div key={item.id}>
                    <span>
                      <strong>{item.description}</strong>
                      <small>
                        {data.categories.find(
                          (category) => category.id === item.categoryId,
                        )?.name ?? "Sem categoria"}
                        {" · "}
                        {item.occurredOn.split("-").reverse().join("/")}
                      </small>
                    </span>
                    <strong className={item.direction}>
                      {item.direction === "expense" ? "−" : "+"}
                      {formatMinor(item.amountMinor)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      )}
      {area === "parameters" && (
        <section
          className="finance-parameters"
          aria-label="Parâmetros dos lançamentos"
        >
          <div className="parameter-heading">
            <div>
              <h3>Contas</h3>
            </div>
            {addButton("account")}
          </div>
          <div className="parameter-grid">
            {activeAccounts.length === 0 ? (
              <p className="muted finance-empty-state">
                Nenhuma conta cadastrada.
              </p>
            ) : (
              activeAccounts.map((account) => (
                <article key={account.id} className="parameter-card">
                  <div>
                    <strong>{account.name}</strong>
                    <small>
                      {accountTypeLabels[account.accountType] ??
                        account.accountType}{" "}
                      ·{" "}
                      {account.visibility === "private"
                        ? "Privada"
                        : "Compartilhada"}
                    </small>
                  </div>
                  <div className="parameter-actions">
                    <button
                      disabled={
                        busy ||
                        uncertain ||
                        proposal !== null ||
                        importOpen ||
                        exportOpen
                      }
                      type="button"
                      className="finance-icon-button"
                      aria-label={`Renomear conta ${account.name}`}
                      title="Renomear conta"
                      onClick={() =>
                        renameAccount(account.id, account.version, account.name)
                      }
                    >
                      <TaskIcon name="pencil" />
                    </button>
                    <button
                      disabled={
                        busy ||
                        uncertain ||
                        proposal !== null ||
                        importOpen ||
                        exportOpen
                      }
                      type="button"
                      className="finance-icon-button danger-text"
                      aria-label={`Arquivar conta ${account.name}`}
                      title="Arquivar conta"
                      onClick={() =>
                        void prepare({
                          commandId: crypto.randomUUID(),
                          type: "archive_account",
                          payload: {
                            accountId: account.id,
                            expectedVersion: account.version,
                          },
                        })
                      }
                    >
                      <TaskIcon name="trash" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
          <div className="parameter-heading">
            <div>
              <h3>Categorias</h3>
            </div>
            {addButton("category")}
          </div>
          <div className="parameter-grid">
            {activeCategories.length === 0 ? (
              <p className="muted finance-empty-state">
                Nenhuma categoria cadastrada.
              </p>
            ) : (
              activeCategories.map((category) => (
                <article key={category.id} className="parameter-card">
                  <div>
                    <strong>{category.name}</strong>
                    <small>
                      {categoryKindLabels[category.kind]} ·{" "}
                      {category.visibility === "private"
                        ? "Privada"
                        : "Compartilhada"}
                    </small>
                  </div>
                  <div className="parameter-actions">
                    <button
                      disabled={
                        busy ||
                        uncertain ||
                        proposal !== null ||
                        importOpen ||
                        exportOpen
                      }
                      type="button"
                      className="finance-icon-button"
                      aria-label={`Renomear categoria ${category.name}`}
                      title="Renomear categoria"
                      onClick={() =>
                        renameCategory(
                          category.id,
                          category.version,
                          category.name,
                        )
                      }
                    >
                      <TaskIcon name="pencil" />
                    </button>
                    <button
                      disabled={
                        busy ||
                        uncertain ||
                        proposal !== null ||
                        importOpen ||
                        exportOpen
                      }
                      type="button"
                      className="finance-icon-button danger-text"
                      aria-label={`Arquivar categoria ${category.name}`}
                      title="Arquivar categoria"
                      onClick={() =>
                        void prepare({
                          commandId: crypto.randomUUID(),
                          type: "archive_category",
                          payload: {
                            categoryId: category.id,
                            expectedVersion: category.version,
                          },
                        })
                      }
                    >
                      <TaskIcon name="trash" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}
      {area === "transactions" && (
        <section
          className="finance-transactions sharing-surface"
          aria-labelledby="finance-transactions-title"
        >
          <div className="finance-card-heading">
            <h3 id="finance-transactions-title">Lançamentos</h3>
            <div className="finance-export-actions">
              <button
                type="button"
                className="finance-icon-button"
                aria-label="Importar lançamentos"
                title="Importar lançamentos"
                aria-haspopup="dialog"
                disabled={loading || busy || uncertain || proposal !== null}
                onClick={() => setImportOpen(true)}
              >
                <TaskIcon name="upload" />
              </button>
              <button
                type="button"
                className="finance-icon-button"
                aria-label="Exportar lançamentos"
                title="Exportar lançamentos"
                aria-haspopup="dialog"
                disabled={loading || busy || uncertain || !exportRows.length}
                onClick={() => setExportOpen(true)}
              >
                <TaskIcon name="download" />
              </button>
              <button
                type="button"
                className="finance-icon-button"
                aria-label="Novo lançamento"
                title="Novo lançamento"
                aria-haspopup="dialog"
                disabled={
                  busy ||
                  loading ||
                  uncertain ||
                  proposal !== null ||
                  importOpen ||
                  exportOpen
                }
                onClick={() => openEditor("transaction")}
              >
                <TaskIcon name="plus" />
              </button>
            </div>
          </div>
          <div className="finance-list" aria-live="polite">
            {loading ? (
              <p className="finance-empty-state" role="status">
                Carregando finanças…
              </p>
            ) : data.transactions.length === 0 ? (
              <p className="muted finance-empty-state">
                Nenhum lançamento visível.
              </p>
            ) : (
              data.transactions.map((item) => (
                <article key={item.id}>
                  <div>
                    <strong>{item.description}</strong>
                    <small>
                      {item.occurredOn.split("-").reverse().join("/")} ·{" "}
                      {item.visibility === "private"
                        ? "Privado"
                        : "Compartilhado"}
                    </small>
                  </div>
                  <strong className={item.direction}>
                    {item.direction === "expense" ? "−" : "+"}
                    {formatMinor(item.amountMinor)}
                  </strong>
                  {item.status === "posted" &&
                    !item.reversalOfId &&
                    !reversedTransactionIds.has(item.id) && (
                      <button
                        onClick={() => {
                          setEditTarget({
                            id: item.id,
                            version: 0,
                            name: "",
                            kind: "reversal",
                          });
                          setEditorOpen(true);
                        }}
                      >
                        Estornar
                      </button>
                    )}
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {area === "planning" && (
        <section
          className="finance-planning sharing-surface"
          aria-label="Planejamento financeiro"
        >
          <div className="parameter-heading">
            <div>
              <h3>Orçamentos</h3>
              <p>Limites de gastos por categoria e mês.</p>
            </div>
            {addButton("budget")}
          </div>
          {data.budgets.length === 0 ? (
            <p className="muted finance-empty-state">
              Nenhum orçamento cadastrado.
            </p>
          ) : (
            data.budgets.map((item) => (
              <div className="finance-planning-row" key={item.id}>
                <div>
                  <strong>
                    {data.categories.find(
                      (category) => category.id === item.categoryId,
                    )?.name ?? "Categoria"}
                  </strong>
                  <small>
                    {item.month.slice(0, 7).split("-").reverse().join("/")}
                  </small>
                </div>
                <strong>{formatMinor(item.amountMinor)}</strong>
              </div>
            ))
          )}
          <div className="parameter-heading">
            <div>
              <h3>Recorrências</h3>
              <p>Receitas e despesas que se repetem.</p>
            </div>
            {addButton("recurrence")}
          </div>
          {data.recurrences.length === 0 ? (
            <p className="muted finance-empty-state">
              Nenhuma recorrência cadastrada.
            </p>
          ) : (
            data.recurrences.map((item) => (
              <div className="finance-planning-row" key={item.id}>
                <div>
                  <strong>{item.description}</strong>
                  <small>
                    Próxima: {item.nextDueOn.split("-").reverse().join("/")}
                  </small>
                </div>
                <strong>{formatMinor(item.amountMinor)}</strong>
              </div>
            ))
          )}
          <div className="parameter-heading">
            <div>
              <h3>Parcelamentos</h3>
              <p>Distribua uma despesa entre os próximos meses.</p>
            </div>
            {addButton("installment")}
          </div>
        </section>
      )}

      <TaskCardDialog
        open={active && exportOpen}
        title="Exportar lançamentos"
        className="finance-workspace finance-editor"
        onClose={() => setExportOpen(false)}
      >
        <div className="task-dialog-fields">
          <p>Escolha o formato para baixar os lançamentos visíveis da lista.</p>
          <div className="task-dialog-actions">
            <DialogCloseButton>Cancelar</DialogCloseButton>
            <button
              type="button"
              disabled={!exportRows.length}
              onClick={() => {
                downloadFinanceExport("json", exportRows);
                setExportOpen(false);
              }}
            >
              Exportar JSON
            </button>
            <button
              type="button"
              disabled={!exportRows.length}
              onClick={() => {
                downloadFinanceExport("csv", exportRows);
                setExportOpen(false);
              }}
            >
              Exportar CSV
            </button>
          </div>
        </div>
      </TaskCardDialog>
      {importOpen && (
        <FinanceImportDialog
          gateway={gateway}
          accounts={data.accounts}
          categories={data.categories}
          active={active}
          onClose={() => setImportOpen(false)}
          onCommitted={() => void reload()}
        />
      )}
      <TaskCardDialog
        key={dialogEpoch}
        open={active && (editorOpen || proposal !== null)}
        title={
          proposal && !directSave
            ? "Revise antes de confirmar"
            : editTarget
              ? editTarget.kind === "reversal"
                ? "Estornar lançamento"
                : "Renomear cadastro"
              : categoryCreation
                ? mode === "transaction"
                  ? "Nova categoria para o lançamento"
                  : "Nova categoria para o planejamento"
                : (editorTitles[mode] ?? "Novo lançamento")
        }
        busy={busy || uncertain}
        className="finance-workspace finance-editor"
        onClose={() => {
          if (pendingConfirmation.current || inFlight.current || busy) {
            if (active) setDialogEpoch((value) => value + 1);
            return;
          }
          setCategoryCreation(null);
          setEditorOpen(false);
          setProposal(null);
          setEditTarget(null);
          setNotice(null);
        }}
      >
        {editorOpen && (
          <form
            ref={entryFormRef}
            className="task-dialog-fields finance-editor-form"
            onSubmit={submit}
            hidden={proposal !== null || categoryCreation !== null}
          >
            {notice && <p role="alert">{notice.text}</p>}
            {editTarget ? (
              <label>
                {editTarget.kind === "reversal" ? "Motivo do estorno" : "Nome"}
                <input
                  name={editTarget.kind === "reversal" ? "reason" : "name"}
                  defaultValue={editTarget.name}
                  required
                  maxLength={editTarget.kind === "reversal" ? 500 : 120}
                />
              </label>
            ) : mode === "transaction" ||
              mode === "recurrence" ||
              mode === "installment" ||
              mode === "budget" ? (
              <FinanceTransactionFields
                mode={mode}
                draft={entryDraft}
                onDraftChange={setEntryDraft}
                accounts={activeAccounts}
                categories={activeCategories}
                categoryId={entryCategoryId}
                onCategoryChange={setEntryCategoryId}
                onCreateCategory={(context) => {
                  setNotice(null);
                  setCategoryName("");
                  returningToEntry.current = true;
                  setCategoryCreation(context);
                }}
              />
            ) : (
              <>
                {(mode === "account" || mode === "category") && (
                  <label>
                    Nome
                    <input name="name" required maxLength={120} />
                  </label>
                )}
                {mode === "account" && (
                  <label>
                    Tipo
                    <select name="accountType">
                      <option value="checking">Conta corrente</option>
                      <option value="savings">Poupança</option>
                      <option value="cash">Dinheiro</option>
                      <option value="credit_card">Cartão</option>
                      <option value="other">Outra</option>
                    </select>
                  </label>
                )}
                {mode === "category" && (
                  <label>
                    Finalidade
                    <select name="kind">
                      <option value="both">Receita e despesa</option>
                      <option value="expense">Despesa</option>
                      <option value="income">Receita</option>
                    </select>
                  </label>
                )}
                <label>
                  Visibilidade
                  <select name="visibility">
                    <option value="household">Compartilhada</option>
                    <option value="private">Privada</option>
                  </select>
                </label>
              </>
            )}
            <div className="task-dialog-actions">
              <DialogCloseButton disabled={busy}>Cancelar</DialogCloseButton>
              <button className="primary-button" disabled={busy || loading}>
                {busy
                  ? "Salvando…"
                  : editTarget?.kind === "reversal"
                    ? "Revisar estorno"
                    : "Salvar"}
              </button>
            </div>
          </form>
        )}
        {categoryCreation && (
          <form
            className="task-dialog-fields finance-editor-form"
            hidden={proposal !== null}
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void prepare({
                commandId: crypto.randomUUID(),
                type: "create_category",
                payload: {
                  name: String(form.get("name")).trim(),
                  kind: categoryCreation.kind,
                  visibility: categoryCreation.visibility,
                },
              });
            }}
          >
            {notice && <p role="alert">{notice.text}</p>}
            <label>
              Nome da categoria
              <input
                ref={categoryNameRef}
                name="name"
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                required
                maxLength={120}
                placeholder="Ex.: Alimentação"
              />
            </label>
            <p className="finance-entry-visibility">
              {categoryCreation.kind === "expense"
                ? "Para despesas"
                : "Para receitas"}{" "}
              ·{" "}
              {categoryCreation.visibility === "private"
                ? mode === "budget"
                  ? "Privada, como o orçamento."
                  : "Privada, como a conta selecionada."
                : mode === "budget"
                  ? "Compartilhada com a casa, como o orçamento."
                  : "Compartilhada com a casa, como a conta selecionada."}
            </p>
            <div className="task-dialog-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCategoryCreation(null);
                  setNotice(null);
                }}
              >
                {mode === "transaction"
                  ? "Voltar ao lançamento"
                  : "Voltar ao planejamento"}
              </button>
              <button className="primary-button" disabled={busy}>
                {busy ? "Salvando…" : "Salvar categoria"}
              </button>
            </div>
          </form>
        )}
        {proposal && directSave ? (
          <>
            {notice && <p role="alert">{notice.text}</p>}
            <FinanceSaveState
              busy={busy}
              uncertain={uncertain}
              onRetry={() => void confirm()}
            />
          </>
        ) : (
          proposal && (
            <div className="task-dialog-fields">
              {notice && <p role="alert">{notice.text}</p>}
              <p>{proposal.summary}</p>
              <dl className="finance-review">
                {Object.entries(proposal.review).map(([key, value]) => (
                  <div key={key}>
                    <dt>{reviewLabels[key] ?? key}</dt>
                    <dd>
                      {key === "amountMinor" || key === "originalAmountMinor"
                        ? formatMinor(String(value))
                        : key === "direction" || key === "originalDirection"
                          ? value === "income"
                            ? "Receita"
                            : "Despesa"
                          : key === "visibility"
                            ? value === "private"
                              ? "Privada"
                              : "Compartilhada"
                            : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="task-dialog-actions">
                <button
                  onClick={() => setProposal(null)}
                  disabled={busy || uncertain}
                >
                  Voltar
                </button>
                <button
                  className="primary-button"
                  onClick={() => void confirm()}
                  disabled={busy}
                >
                  {uncertain ? "Verificar confirmação" : "Confirmar operação"}
                </button>
              </div>
            </div>
          )
        )}
      </TaskCardDialog>
    </section>
  );
}
