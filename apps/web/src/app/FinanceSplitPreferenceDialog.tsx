import "../dialog-pattern.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  splitPreferenceCommandSchema,
  type SplitPreference,
  type SplitPreferenceProposal,
} from "@gabio/contracts";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";

export function FinanceSplitPreferenceDialog({
  gateway,
  preference,
  active,
  onClose,
  onDone,
  onPendingChange,
}: {
  gateway: AppGateway;
  preference: SplitPreference;
  active: boolean;
  onClose: () => void;
  onDone: () => void;
  onPendingChange?: ((pending: boolean) => void) | undefined;
}) {
  const [method, setMethod] = useState(preference.splitMethod),
    [value, setValue] = useState(percent(preference.ownBasisPoints));
  const [proposal, setProposal] = useState<SplitPreferenceProposal | null>(
      null,
    ),
    [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    alive = useRef(true),
    inFlight = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (active && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    if (!active && dialog.current?.open) dialog.current.close();
  }, [active]);
  useEffect(() => {
    if (proposal && dialog.current) {
      dialog.current.scrollTop = 0;
      dialog.current
        .querySelector<HTMLElement>("h3")
        ?.focus({ preventScroll: true });
    }
  }, [proposal]);
  function close() {
    if (!inFlight.current && !uncertain) onClose();
  }
  async function prepare(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current || proposal) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para revisar a divisão padrão.");
      return;
    }
    try {
      if (!/^\d{1,3}([,.]\d{1,2})?$/.test(value.trim()))
        throw new Error("percentage");
      const [whole, decimals = ""] = value.trim().split(/[,.]/);
      const ownBasisPoints =
        method === "equal"
          ? 5000
          : Number(whole) * 100 + Number(decimals.padEnd(2, "0"));
      const command = splitPreferenceCommandSchema.parse({
        schemaVersion: 1,
        commandId: crypto.randomUUID(),
        type: "set_own_split_preference",
        payload: {
          expectedVersion: preference.version,
          otherUserId: preference.otherUserId,
          splitMethod: method,
          ownBasisPoints,
        },
      });
      inFlight.current = true;
      setBusy(true);
      setNotice(null);
      const result = await gateway.prepareSplitPreference!(command);
      if (alive.current) setProposal(result);
    } catch {
      if (alive.current)
        setNotice(
          "Confira o percentual entre 0 e 100. Se o padrão mudou, feche e atualize a Casa.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function confirm() {
    if (!proposal || inFlight.current) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para verificar a confirmação.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    onPendingChange?.(true);
    try {
      await gateway.confirmSplitPreference!({
        commandId: proposal.commandId,
        proposalId: proposal.proposalId,
        confirmationHash: proposal.commandHash,
      });
      if (alive.current) {
        onPendingChange?.(false);
        onDone();
      }
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        setUncertain(false);
        setProposal(null);
        setNotice(
          "A revisão venceu ou os participantes mudaram. Feche e atualize a Casa antes de revisar novamente.",
        );
      } else {
        setUncertain(true);
        setNotice(
          "O resultado ainda não foi verificado. Verifique a mesma confirmação antes de outra operação.",
        );
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="sharing-dialog"
      aria-labelledby="split-preference-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="section-heading">
        <h3 id="split-preference-title" tabIndex={-1}>
          {proposal ? "Revise a divisão padrão" : "Minha divisão padrão"}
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
      {notice && <p role="alert">{notice}</p>}
      <p>
        Usada somente nas próximas compras que você registrar. Cada compra
        continua exigindo revisão. O histórico permanece como foi registrado.
      </p>
      {proposal ? (
        <>
          <p>Sua participação: {percent(proposal.review.ownBasisPoints)}%.</p>
          <p>
            {proposal.review.otherDisplayName}:{" "}
            {percent(proposal.review.otherBasisPoints)}%.
          </p>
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
                : "Confirmar divisão padrão"}
          </button>
          {!uncertain && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setProposal(null)}
            >
              Voltar à edição
            </button>
          )}
        </>
      ) : (
        <form onSubmit={(e) => void prepare(e)}>
          <label>
            Divisão padrão
            <select
              value={method}
              disabled={busy}
              onChange={(e) => {
                setMethod(e.target.value as "equal" | "percentage");
                if (e.target.value === "equal") setValue("50");
              }}
            >
              <option value="equal">Meio a meio</option>
              <option value="percentage">Por percentual</option>
            </select>
          </label>
          {method === "percentage" && (
            <label>
              Minha participação (%)
              <input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                inputMode="decimal"
                required
                maxLength={6}
                disabled={busy}
              />
            </label>
          )}
          <button type="submit" disabled={busy}>
            Revisar divisão padrão
          </button>
        </form>
      )}
    </dialog>
  );
}
export function percent(basisPoints: number) {
  return `${Math.floor(basisPoints / 100)},${String(basisPoints % 100).padStart(2, "0")}`;
}
