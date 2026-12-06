import { FinanceSaveState } from "./FinanceSaveState.js";
import "../dialog-pattern.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  financeGatewayCommandSchema,
  financeCommandReceiptSchema,
  type FinanceCommandProposal,
  type FinanceGatewayCommand,
} from "@gabio/contracts";
import {
  GatewayError,
  type AppGateway,
  type FinanceCategory,
} from "../lib/app-gateway.js";
import { TaskCardDialog } from "./TaskCardDialog.js";
import { TaskIcon } from "./TaskIcon.js";

export function FinanceCategoryField({
  gateway,
  categories,
  value,
  onChange,
  active,
  disabled,
  onPendingChange,
  onCatalogChange,
}: {
  gateway: AppGateway;
  categories: Array<{ id: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
  active: boolean;
  disabled: boolean;
  onPendingChange?: ((pending: boolean) => void) | undefined;
  onCatalogChange?:
    ((categories: Array<{ id: string; name: string }>) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<FinanceCategory[] | null>(null);
  const [extra, setExtra] = useState<Array<{ id: string; name: string }>>([]);
  const [name, setName] = useState("");
  const [target, setTarget] = useState<FinanceCategory | null>(null);
  const [proposal, setProposal] = useState<FinanceCommandProposal | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [directSave, setDirectSave] = useState(false);
  const lock = useRef(false),
    generation = useRef(0),
    mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  async function load() {
    const id = ++generation.current;
    try {
      const snapshot = await gateway.loadFinance();
      if (generation.current !== id) return null;
      const rows = snapshot.categories.filter(
        (c) =>
          c.visibility === "household" && !c.isArchived && c.kind !== "income",
      );
      setCatalog(rows);
      setExtra(rows);
      onCatalogChange?.(rows);
      return rows;
    } catch {
      if (generation.current === id)
        setNotice("Não foi possível carregar as categorias. Tente novamente.");
      return null;
    }
  }
  async function prepare(command: FinanceGatewayCommand) {
    if (lock.current) return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para revisar a categoria.");
      return;
    }
    const direct = command.type !== "archive_category";
    setDirectSave(direct);
    if (direct) onPendingChange?.(true);
    lock.current = true;
    setBusy(true);
    setNotice("");
    const id = generation.current;
    try {
      const result = await gateway.prepareFinanceCommand(
        financeGatewayCommandSchema.parse(command),
      );
      if (
        result.commandId !== command.commandId ||
        result.review.operation !== command.type
      )
        throw new Error("Mismatched proposal");
      if (mounted.current && generation.current === id) {
        setProposal(result);
        if (direct) await confirm(result, true);
      }
    } catch {
      if (direct) onPendingChange?.(false);
      if (generation.current === id)
        setNotice(
          "Não foi possível preparar a categoria. Confira o nome e atualize a lista.",
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function confirm(
    currentProposal: FinanceCommandProposal | null = proposal,
    lockHeld = false,
  ) {
    if (!currentProposal || (lock.current && !lockHeld)) return;
    if (!navigator.onLine) {
      setUncertain(true);
      onPendingChange?.(true);
      setNotice("Conecte-se à internet para verificar a confirmação.");
      return;
    }
    lock.current = true;
    setBusy(true);
    onPendingChange?.(true);
    const id = generation.current;
    try {
      const receipt = await gateway.confirmFinanceCommand({
        commandId: currentProposal.commandId,
        proposalId: currentProposal.proposalId,
        confirmationHash: currentProposal.commandHash,
      });
      if (!mounted.current || generation.current !== id) return;
      const checked = financeCommandReceiptSchema.parse(receipt);
      if (
        checked.commandId !== currentProposal.commandId ||
        checked.commandHash !== currentProposal.commandHash ||
        (currentProposal.review.operation === "create_category" &&
          checked.affectedIds.length !== 1)
      )
        throw new Error("Mismatched category receipt");
      onPendingChange?.(false);
      setUncertain(false);
      setProposal(null);
      setName("");
      setTarget(null);
      const rows = await load();
      if (rows && currentProposal.review.operation === "create_category") {
        const created = rows.find((c) => checked.affectedIds.includes(c.id));
        if (created) onChange(created.id);
      }
      if (rows && value && !rows.some((c) => c.id === value)) onChange("");
      setNotice("Categoria atualizada.");
    } catch (error) {
      if (!mounted.current || generation.current !== id) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        onPendingChange?.(false);
        setUncertain(false);
        setProposal(null);
        await load();
        setNotice("A categoria mudou ou a revisão venceu. Revise novamente.");
      } else {
        setUncertain(true);
        setNotice(
          "Resultado não verificado. Verifique a mesma confirmação antes de continuar.",
        );
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const options = catalog ?? [
    ...new Map([...categories, ...extra].map((c) => [c.id, c])).values(),
  ];
  return (
    <>
      <label>
        Categoria
        <select
          name="category"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Sem categoria</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="finance-text-action"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          setNotice("");
          void load();
        }}
      >
        Criar ou gerenciar categorias
      </button>
      {createPortal(
        <TaskCardDialog
          open={active && open}
          title="Categorias da casa"
          closeLabel="Fechar categorias"
          busy={busy || uncertain}
          canClose={() => !lock.current && !uncertain}
          onClose={() => {
            if (lock.current || uncertain) return;
            setOpen(false);
            setProposal(null);
          }}
          className="finance-operation-dialog"
        >
          <div className="finance-dialog-body">
            {notice && <p role="status">{notice}</p>}
            {proposal && directSave ? (
              <FinanceSaveState
                busy={busy}
                uncertain={uncertain}
                onRetry={() => void confirm()}
              />
            ) : proposal ? (
              <>
                <h3>Revise a categoria</h3>
                <p>{proposal.summary}</p>
                <p>
                  {proposal.review.targetName ?? name} · Compartilhada com a
                  casa
                </p>
                {proposal.review.operation === "archive_category" && (
                  <p>
                    Os lançamentos anteriores manterão a categoria no histórico.
                  </p>
                )}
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
                    {uncertain ? "Verificar salvamento" : "Confirmar categoria"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <label>
                  Nome da categoria
                  <input
                    value={name}
                    maxLength={120}
                    disabled={busy}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className="sharing-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy || !name.trim()}
                    onClick={() =>
                      void prepare(
                        target
                          ? {
                              commandId: crypto.randomUUID(),
                              type: "update_category",
                              payload: {
                                categoryId: target.id,
                                expectedVersion: target.version,
                                name: name.trim(),
                              },
                            }
                          : {
                              commandId: crypto.randomUUID(),
                              type: "create_category",
                              payload: {
                                name: name.trim(),
                                kind: "expense",
                                visibility: "household",
                              },
                            },
                      )
                    }
                  >
                    {target ? "Salvar" : "Salvar"}
                  </button>
                  {target && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setTarget(null);
                        setName("");
                      }}
                    >
                      Cancelar renomeação
                    </button>
                  )}
                </div>
                {catalog === null ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void load()}
                  >
                    Carregar categorias
                  </button>
                ) : (
                  <ul className="finance-category-list">
                    {catalog.map((c) => (
                      <li key={c.id}>
                        <span>{c.name}</span>
                        <div className="sharing-actions">
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Renomear ${c.name}`}
                            onClick={() => {
                              setTarget(c);
                              setName(c.name);
                            }}
                          >
                            <TaskIcon name="pencil" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Arquivar ${c.name}`}
                            onClick={() =>
                              void prepare({
                                commandId: crypto.randomUUID(),
                                type: "archive_category",
                                payload: {
                                  categoryId: c.id,
                                  expectedVersion: c.version,
                                },
                              })
                            }
                          >
                            <TaskIcon name="trash" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </TaskCardDialog>,
        document.body,
      )}
    </>
  );
}
