import { FinanceSaveState } from "./FinanceSaveState.js";
import "../dialog-pattern.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  financeAmendmentCommandSchema,
  type FinanceAmendmentCommand,
  type FinanceAmendmentProposal,
  type FinanceCashLink,
  type SharingEvent,
} from "@gabio/contracts";
import { parseBrlMinor } from "@gabio/domain";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { formatMinor } from "../lib/finance-format.js";

export type AmendmentRequest =
  | { mode: "cash"; eventId: string }
  | {
      mode: "replace";
      event: SharingEvent;
      members: Array<{ userId: string; displayName: string }>;
      categories: Array<{ id: string; name: string }>;
    };
export function FinanceAmendmentDialog({
  gateway,
  request,
  active = true,
  onClose,
  onDone,
  onPendingChange,
}: {
  gateway: AppGateway;
  request: AmendmentRequest;
  active?: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [directSave, setDirectSave] = useState(false);
  const [link, setLink] = useState<FinanceCashLink | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const [proposal, setProposal] = useState<FinanceAmendmentProposal | null>(
      null,
    ),
    [notice, setNotice] = useState<string | null>(null);
  const [split, setSplit] = useState("fixed"),
    [draft, setDraft] = useState<Record<string, string>>({});
  const dialog = useRef<HTMLDialogElement>(null),
    alive = useRef(false),
    inFlight = useRef(false);
  const eventId =
    request.mode === "replace" ? request.event.id : request.eventId;
  useEffect(() => {
    alive.current = true;
    let live = true;
    setLoading(true);
    gateway.readFinanceCashLink!(eventId)
      .then((next) => {
        if (live) setLink(next);
      })
      .catch(() => {
        if (live)
          setNotice(
            "Não foi possível consultar sua conta. Feche e tente novamente.",
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      alive.current = false;
      live = false;
    };
  }, [gateway, eventId]);
  useEffect(() => {
    if (active && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    if (!active && dialog.current?.open) dialog.current.close();
  }, [active]);
  useEffect(() => {
    if (proposal && dialog.current) {
      dialog.current.scrollTop = 0;
      dialog.current
        .querySelector<HTMLElement>("#amendment-title")
        ?.focus({ preventScroll: true });
    }
  }, [proposal]);
  const close = () => {
    if (!inFlight.current && !uncertain) onClose();
  };
  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !link || proposal) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para revisar a operação.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setDraft({
      ...Object.fromEntries(
        [...form.entries()].map(([key, value]) => [key, String(value)]),
      ),
      splitMethod: split,
    });
    let command: FinanceAmendmentCommand;
    try {
      const envelope = {
        schemaVersion: 3 as const,
        commandId: crypto.randomUUID(),
      };
      if (request.mode === "replace")
        command = financeAmendmentCommandSchema.parse({
          ...envelope,
          type: "replace_shared_expense",
          payload: {
            eventId,
            reason: String(form.get("reason")),
            paymentAccountId: form.get("account") || null,
            expense: {
              description: String(form.get("description")),
              amountMinor: parseBrlMinor(String(form.get("amount"))),
              currencyCode: "BRL",
              occurredOn: String(form.get("date")),
              categoryId: form.get("category") || null,
              splitMethod: split,
              members: request.members.map((member) => ({
                userId: member.userId,
                value:
                  split === "equal"
                    ? "1"
                    : zeroOrMinor(String(form.get(member.userId))),
              })),
            },
          },
        });
      else if (link.status === "reconcile")
        command = {
          ...envelope,
          type: "reconcile_own_cash_payment",
          payload: {
            cashEntryId: link.cashEntryId!,
            reason: String(form.get("reason")),
          },
        };
      else
        command = {
          ...envelope,
          type: "link_own_cash_payment",
          payload: { eventId, accountId: String(form.get("account")) },
        };
      command = financeAmendmentCommandSchema.parse(command);
    } catch {
      setNotice(
        "Confira os campos. As partes devem somar o total da compra, ou 100%.",
      );
      return;
    }
    const direct = command.type === "link_own_cash_payment";
    setDirectSave(direct);
    inFlight.current = true;
    if (direct) onPendingChange?.(true);
    setBusy(true);
    setNotice(null);
    try {
      const next = await gateway.prepareFinanceAmendment!(command);
      if (
        next.commandId !== command.commandId ||
        next.review.operation !== command.type
      )
        throw new Error("Mismatched amendment proposal");
      if (alive.current) {
        setProposal(next);
        if (direct) await confirm(next, true);
      }
    } catch {
      if (direct) onPendingChange?.(false);
      if (alive.current)
        setNotice(
          "Não foi possível preparar a operação. Confira os dados e tente novamente.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function confirm(currentProposal = proposal, lockHeld = false) {
    if (!currentProposal || (inFlight.current && !lockHeld)) return;
    if (!navigator.onLine) {
      setUncertain(true);
      onPendingChange?.(true);
      setNotice("Conecte-se à internet para verificar a operação.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    onPendingChange?.(true);
    try {
      await gateway.confirmFinanceAmendment!({
        commandId: currentProposal.commandId,
        proposalId: currentProposal.proposalId,
        confirmationHash: currentProposal.commandHash,
      });
      if (!alive.current) return;
      onPendingChange?.(false);
      onDone("Operação registrada. O histórico foi preservado.");
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        onDone(
          "Os dados mudaram ou a revisão venceu. Abra a operação e revise novamente.",
        );
      } else {
        setUncertain(true);
        setNotice(
          "O resultado ainda não foi verificado. Verifique a mesma confirmação para evitar duplicidade.",
        );
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const title =
    request.mode === "replace"
      ? "Corrigir compra"
      : link?.status === "reconcile"
        ? "Conciliar meu acerto"
        : "Conta usada no pagamento";
  const memberName = (id: string) =>
    request.mode === "replace"
      ? (request.members.find((member) => member.userId === id)?.displayName ??
        "Membro")
      : "Membro";
  return (
    <dialog
      ref={dialog}
      className="sharing-dialog"
      aria-labelledby="amendment-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (active && !inFlight.current && !uncertain) onClose();
      }}
    >
      <header className="section-heading">
        <h3 id="amendment-title" tabIndex={-1}>
          {proposal && !directSave ? "Revise antes de confirmar" : title}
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
      {loading ? (
        <p role="status">Carregando dados da sua conta…</p>
      ) : proposal && directSave ? (
        <FinanceSaveState
          busy={busy}
          uncertain={uncertain}
          onRetry={() => void confirm()}
        />
      ) : proposal ? (
        <section aria-label="Revisão da operação">
          <p>{proposal.review.description}</p>
          <dl>
            {proposal.review.originalAmountMinor && (
              <>
                <dt>Valor original</dt>
                <dd>{formatMinor(proposal.review.originalAmountMinor)}</dd>
              </>
            )}
            <dt>Valor</dt>
            <dd>{formatMinor(proposal.review.amountMinor)}</dd>
            <dt>Data</dt>
            <dd>{proposal.review.occurredOn.split("-").reverse().join("/")}</dd>
            {proposal.review.reason && (
              <>
                <dt>Motivo</dt>
                <dd>{proposal.review.reason}</dd>
              </>
            )}
            {proposal.review.originalAccountName && (
              <>
                <dt>Conta do pagamento original</dt>
                <dd>{proposal.review.originalAccountName}</dd>
              </>
            )}
            <dt>Minha conta</dt>
            <dd>
              {proposal.review.accountName ?? "Sem novo movimento de caixa"}
            </dd>
            {request.mode === "replace" && (
              <>
                <dt>Categoria</dt>
                <dd>{proposal.review.categoryName ?? "Sem categoria"}</dd>
              </>
            )}
            {proposal.review.direction && (
              <>
                <dt>Movimento na conta</dt>
                <dd>
                  {proposal.review.direction === "income" ? "Entrada" : "Saída"}
                </dd>
              </>
            )}
          </dl>
          {proposal.review.shares.map((share) => (
            <p key={share.userId}>
              {memberName(share.userId)}: {formatMinor(share.amountMinor)}
            </p>
          ))}
          <p>
            Seu crédito de acerto:{" "}
            {formatMinor(proposal.review.creditBeforeMinor)} →{" "}
            {formatMinor(proposal.review.creditAfterMinor)}.
          </p>
          <p>
            {request.mode === "replace"
              ? "O original será estornado e a compra corrigida será registrada na mesma operação. Descrição e divisão são compartilhadas; dados da conta são privados."
              : "Conta e movimento são privados. Esta operação não transfere dinheiro nem altera o rateio."}
          </p>
          <p>
            Em compras, cancelar ou corrigir compensa automaticamente o
            pagamento original na sua conta, inclusive arquivada. Em acertos,
            cada dono concilia a própria ponta após registrar a devolução ou
            corrigir um registro incorreto.
          </p>
          <div className="sharing-actions">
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
              {busy
                ? "Verificando…"
                : uncertain
                  ? "Verificar confirmação"
                  : "Confirmar operação"}
            </button>
          </div>
        </section>
      ) : (
        link && (
          <>
            {request.mode === "replace" ? (
              <form onSubmit={(event) => void prepare(event)}>
                <label>
                  Descrição corrigida
                  <input
                    name="description"
                    required
                    maxLength={500}
                    defaultValue={
                      draft.description ?? request.event.description
                    }
                    disabled={busy}
                  />
                </label>
                <label>
                  Valor corrigido (R$)
                  <input
                    name="amount"
                    inputMode="decimal"
                    required
                    defaultValue={
                      draft.amount ?? decimal(request.event.amountMinor)
                    }
                    disabled={busy}
                  />
                </label>
                <label>
                  Data
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={draft.date ?? request.event.occurredOn}
                    disabled={busy}
                  />
                </label>
                <label>
                  Categoria
                  <select
                    name="category"
                    defaultValue={
                      draft.category ?? request.event.categoryId ?? ""
                    }
                    disabled={busy}
                  >
                    <option value="">Sem categoria</option>
                    {request.categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Divisão
                  <select
                    value={split}
                    onChange={(event) => setSplit(event.target.value)}
                    disabled={busy}
                  >
                    <option value="fixed">Por valores</option>
                    <option value="equal">Meio a meio</option>
                    <option value="percentage">Por percentual</option>
                  </select>
                </label>
                {split !== "equal" &&
                  request.members.map((member) => (
                    <label key={`${split}:${member.userId}`}>
                      {member.displayName} (
                      {split === "percentage" ? "%" : "R$"})
                      <input
                        name={member.userId}
                        inputMode="decimal"
                        required
                        defaultValue={
                          (draft.splitMethod === split
                            ? draft[member.userId]
                            : undefined) ??
                          (split === "percentage"
                            ? "50"
                            : decimal(
                                request.event.shares.find(
                                  (share) => share.userId === member.userId,
                                )?.amountMinor ?? "0",
                              ))
                        }
                        disabled={busy}
                      />
                    </label>
                  ))}
                <label>
                  Conta do novo pagamento
                  <select
                    name="account"
                    defaultValue={
                      draft.account ??
                      (link.accounts.some(
                        (account) => account.id === link.accountId,
                      )
                        ? (link.accountId ?? "")
                        : "")
                    }
                    disabled={busy}
                  >
                    <option value="">Não registrar movimento de caixa</option>
                    {link.accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Motivo da correção
                  <textarea
                    name="reason"
                    required
                    maxLength={500}
                    defaultValue={draft.reason ?? ""}
                    disabled={busy}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  Revisar correção
                </button>
              </form>
            ) : link.status === "unlinked" ? (
              <form onSubmit={(event) => void prepare(event)}>
                <p>
                  Somente você verá esta conta. O gasto e o rateio não serão
                  duplicados.
                </p>
                {link.accounts.length ? (
                  <>
                    <label>
                      Minha conta privada
                      <select
                        name="account"
                        required
                        defaultValue={draft.account ?? ""}
                        disabled={busy}
                      >
                        <option value="" disabled>
                          Selecione uma conta
                        </option>
                        {link.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" disabled={busy}>
                      Salvar conta do pagamento
                    </button>
                  </>
                ) : (
                  <p>
                    Crie uma conta privada em Meu financeiro para registrar o
                    pagamento.
                  </p>
                )}
              </form>
            ) : link.status === "reconcile" ? (
              <form onSubmit={(event) => void prepare(event)}>
                <p>
                  O acerto foi estornado. Seu movimento na conta{" "}
                  {link.accountName} continua registrado. Confirme o inverso
                  apenas se o dinheiro foi devolvido ou o registro original
                  estava incorreto.
                </p>
                <label>
                  Motivo da conciliação
                  <textarea
                    name="reason"
                    required
                    maxLength={500}
                    defaultValue={draft.reason ?? ""}
                    disabled={busy}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  Revisar conciliação
                </button>
              </form>
            ) : (
              <p>
                {link.status === "linked"
                  ? `Pagamento já registrado na sua conta ${link.accountName}.`
                  : link.status === "reconciled"
                    ? "Seu movimento já foi conciliado."
                    : "Este lançamento não permite registrar pagamento na sua conta."}
              </p>
            )}
          </>
        )
      )}
    </dialog>
  );
}
function decimal(value: string) {
  const amount = BigInt(value);
  return `${amount / 100n},${String(amount % 100n).padStart(2, "0")}`;
}
function zeroOrMinor(value: string) {
  return /^0([,.]0{1,2})?$/.test(value.trim()) ? "0" : parseBrlMinor(value);
}
