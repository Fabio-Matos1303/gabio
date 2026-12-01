import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  financeCommandProposalSchema,
  financeCommandReceiptSchema,
  type FinanceCommandProposal,
} from "@gabio/contracts";
import {
  GatewayError,
  type AppGateway,
  type FinanceAccount,
  type FinanceCategory,
} from "../lib/app-gateway.js";
import {
  buildFinanceImportCommands,
  downloadFinanceImportTemplate,
  MAX_FINANCE_IMPORT_BYTES,
  parseFinanceImportCsv,
  type FinanceImportRow,
  type ImportedCommand,
} from "../lib/finance-import.js";
import { formatMinor } from "../lib/finance-format.js";
import { DialogCloseButton, TaskCardDialog } from "./TaskCardDialog.js";

type Item = {
  command: ImportedCommand;
  proposal: FinanceCommandProposal | null;
  confirmed: boolean;
  replayed: boolean;
};
function verifyProposal(value: unknown, command: ImportedCommand) {
  const proposal = financeCommandProposalSchema.parse(value),
    review = proposal.review,
    payload = command.payload;
  if (
    proposal.commandId !== command.commandId ||
    review.operation !== "create_transaction" ||
    review.targetId !== payload.accountId ||
    !review.accountName ||
    review.description !== payload.description ||
    review.direction !== payload.direction ||
    review.amountMinor !== String(payload.amountMinor) ||
    review.date !== payload.occurredOn ||
    review.visibility !== payload.visibility
  )
    throw new Error(
      "A revisão não corresponde ao arquivo. Recarregue os dados e tente novamente.",
    );
  return proposal;
}
export function FinanceImportDialog({
  gateway,
  accounts,
  categories,
  active,
  onClose,
  onCommitted,
}: {
  gateway: AppGateway;
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  active: boolean;
  onClose: () => void;
  onCommitted: () => void;
}) {
  const [accountId, setAccountId] = useState("");
  const [rows, setRows] = useState<FinanceImportRow[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const [ready, setReady] = useState(false),
    [consent, setConsent] = useState(false);
  const [dialogEpoch, setDialogEpoch] = useState(0);
  const [notice, setNotice] = useState(""),
    [progress, setProgress] = useState("");
  const alive = useRef(true),
    inFlight = useRef(false),
    uncertainRef = useRef(false),
    readVersion = useRef(0);
  const activeAccounts = accounts.filter((account) => !account.isArchived);
  const account = activeAccounts.find(
    (candidate) => candidate.id === accountId,
  );
  const confirmed = items.filter((item) => item.confirmed).length;
  const complete = items.length > 0 && confirmed === items.length;
  const totals = items.reduce(
    (sum, item) => ({
      ...sum,
      [item.command.payload.direction]:
        sum[item.command.payload.direction] +
        BigInt(item.command.payload.amountMinor),
    }),
    { income: 0n, expense: 0n },
  );
  useEffect(() => {
    if (fieldsRef.current) fieldsRef.current.scrollTop = 0;
  }, [ready, complete, uncertain]);
  const updateItems = () => {
    if (alive.current) setItems(itemsRef.current.map((item) => ({ ...item })));
  };
  function close() {
    if (inFlight.current || uncertainRef.current) {
      // The shared shell dismisses on hashchange before calling onClose.
      // Recreate only the visual shell if the route stays active; keep the batch.
      if (alive.current && active) setDialogEpoch((value) => value + 1);
      return;
    }
    readVersion.current++;
    onClose();
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      readVersion.current++;
    };
  }, []);
  useEffect(() => {
    if (!active && !busy && !uncertain) close();
  });

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    if (inFlight.current || uncertainRef.current || itemsRef.current.length)
      return;
    const file = event.currentTarget.files?.[0],
      version = ++readVersion.current;
    setRows([]);
    setNotice("");
    setReady(false);
    setConsent(false);
    if (!file) return;
    if (!/\.csv$/i.test(file.name) || file.size > MAX_FINANCE_IMPORT_BYTES) {
      setNotice(
        "Escolha um CSV UTF-8 de até 256 KB, baseado no modelo do Gabio.",
      );
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength > MAX_FINANCE_IMPORT_BYTES)
        throw new Error("O arquivo deve ter no máximo 256 KB.");
      if (!alive.current || readVersion.current !== version) return;
      const parsed = parseFinanceImportCsv(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
      setRows(parsed);
    } catch (error) {
      if (alive.current && readVersion.current === version)
        setNotice(
          error instanceof TypeError
            ? "Salve o arquivo como CSV UTF-8."
            : error instanceof Error
              ? error.message
              : "Não foi possível ler o modelo.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function prepare() {
    if (inFlight.current || uncertainRef.current || !account || !rows.length)
      return;
    if (!navigator.onLine) {
      setNotice("Conecte-se à internet para revisar a importação.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    setReady(false);
    setConsent(false);
    try {
      if (!itemsRef.current.length) {
        const commands = await buildFinanceImportCommands(
          rows,
          account,
          categories,
        );
        if (!alive.current) return;
        itemsRef.current = commands.map((command) => ({
          command,
          proposal: null,
          confirmed: false,
          replayed: false,
        }));
        updateItems();
      }
      for (let index = 0; index < itemsRef.current.length; index++) {
        if (!alive.current) return;
        const item = itemsRef.current[index]!;
        if (item.confirmed) continue;
        setProgress(`Revisando ${index + 1} de ${itemsRef.current.length}…`);
        if (
          !item.proposal ||
          Date.parse(item.proposal.expiresAt) <= Date.now()
        ) {
          const result = await gateway.prepareFinanceCommand(item.command);
          if (!alive.current) return;
          item.proposal = verifyProposal(result, item.command);
          updateItems();
        }
      }
      if (alive.current) {
        setReady(true);
        setProgress("");
      }
    } catch (error) {
      if (alive.current)
        setNotice(
          error instanceof GatewayError
            ? "Não foi possível revisar todos os registros. Confira referências, conta e categorias. Uma referência já importada não pode receber outro conteúdo."
            : error instanceof Error
              ? error.message
              : "Não foi possível revisar a importação.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) {
        setBusy(false);
        setProgress("");
      }
    }
  }
  async function confirm() {
    if (inFlight.current || !ready || (!consent && !uncertainRef.current))
      return;
    if (!navigator.onLine) {
      setNotice(
        "Conecte-se à internet para confirmar ou verificar a importação.",
      );
      return;
    }
    if (
      !uncertainRef.current &&
      itemsRef.current.some(
        (item) =>
          !item.confirmed &&
          (!item.proposal || Date.parse(item.proposal.expiresAt) <= Date.now()),
      )
    ) {
      setReady(false);
      setConsent(false);
      setNotice("A revisão venceu. Revise os registros restantes novamente.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    let changed = false;
    try {
      for (let index = 0; index < itemsRef.current.length; index++) {
        if (!alive.current) return;
        const item = itemsRef.current[index]!;
        if (item.confirmed) continue;
        const proposal = item.proposal;
        if (!proposal) throw new GatewayError("Revise novamente.", "conflict");
        setProgress(`Confirmando ${index + 1} de ${itemsRef.current.length}…`);
        uncertainRef.current = true;
        setUncertain(true);
        const result = await gateway.confirmFinanceCommand({
          commandId: proposal.commandId,
          proposalId: proposal.proposalId,
          confirmationHash: proposal.commandHash,
        });
        if (!alive.current) return;
        const receipt = financeCommandReceiptSchema.parse(result);
        if (
          receipt.commandId !== proposal.commandId ||
          receipt.commandHash !== proposal.commandHash
        )
          throw new Error("Confirmação não verificada.");
        item.confirmed = true;
        item.replayed = receipt.replayed;
        uncertainRef.current = false;
        setUncertain(false);
        changed = true;
        updateItems();
      }
      if (alive.current) setNotice("Importação verificada.");
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof GatewayError && error.kind === "conflict") {
        uncertainRef.current = false;
        setUncertain(false);
        setReady(false);
        setConsent(false);
        for (const item of itemsRef.current)
          if (!item.confirmed) item.proposal = null;
        updateItems();
        setNotice(
          "A revisão venceu ou os dados mudaram. Os registros confirmados foram preservados. Revise os restantes novamente.",
        );
      } else {
        uncertainRef.current = true;
        setUncertain(true);
        setNotice(
          "O resultado ainda não foi verificado. Use Verificar importação para retomar a mesma operação, sem duplicar registros.",
        );
      }
    } finally {
      inFlight.current = false;
      if (alive.current) {
        setBusy(false);
        setProgress("");
        if (changed) onCommitted();
      }
    }
  }
  const reviewed = items.filter((item) => item.proposal);
  return (
    <TaskCardDialog
      key={dialogEpoch}
      open={active}
      title={
        complete
          ? "Resultado da importação"
          : ready
            ? "Revise a importação"
            : "Importar lançamentos"
      }
      busy={busy || uncertain}
      className="finance-workspace finance-editor finance-import-dialog"
      onClose={close}
    >
      <div ref={fieldsRef} className="task-dialog-fields">
        {notice && <p role={complete ? "status" : "alert"}>{notice}</p>}
        {progress && <p role="status">{progress}</p>}
        {!items.length && (
          <>
            <p>
              Importe receitas e despesas em uma conta. Compras com divisão
              entre moradores são registradas em Finanças.
            </p>
            <button
              type="button"
              disabled={busy}
              className="finance-import-template"
              onClick={downloadFinanceImportTemplate}
            >
              Baixar modelo CSV
            </button>
            <p className="field-hint">
              CSV UTF-8, separado por ponto e vírgula. Até 50 registros e 256
              KB.
            </p>
            <details className="finance-import-instructions">
              <summary>Como preencher o modelo</summary>
              <p>
                Colunas: referencia, descricao, tipo, valor, data, categoria.
                Use receita ou despesa, valor em reais como 23,50 e data como
                01/12/2026. Categoria é opcional.
              </p>
              <p>
                Use uma referência estável e única por lançamento. Reimportar na
                mesma conta com o mesmo usuário evita cópias; não altere a
                referência ao tentar novamente.
              </p>
            </details>
            <label>
              Conta da importação
              <select
                aria-label="Conta da importação"
                value={accountId}
                disabled={busy}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">Selecione uma conta</option>
                {activeAccounts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ·{" "}
                    {item.visibility === "private"
                      ? "Privada"
                      : "Compartilhada"}
                  </option>
                ))}
              </select>
            </label>
            {account?.visibility === "household" && (
              <p className="field-hint">
                Conta compartilhada: combine quem fará a importação do arquivo.
                A proteção contra repetição vale para o mesmo usuário, conta e
                referência.
              </p>
            )}
            <label>
              Arquivo CSV
              <input
                type="file"
                aria-label="Arquivo CSV"
                accept=".csv,text/csv"
                disabled={busy}
                onChange={(event) => void readFile(event)}
              />
            </label>
            {!activeAccounts.length && (
              <p>Cadastre uma conta antes de importar.</p>
            )}
            {rows.length > 0 && (
              <p>
                {rows.length} registro(s) válido(s). Nenhum lançamento foi
                gravado.
              </p>
            )}
          </>
        )}
        {items.length > 0 && (
          <p>
            {confirmed} de {items.length} registro(s) confirmado(s).{" "}
            {complete
              ? `${items.filter((item) => item.replayed).length} já estava(m) registrado(s).`
              : "Se a importação parar, os confirmados serão preservados e você poderá retomar os restantes."}
          </p>
        )}
        {(ready || complete) && (
          <dl className="finance-import-totals">
            <div>
              <dt>Receitas do arquivo</dt>
              <dd>{formatMinor(totals.income)}</dd>
            </div>
            <div>
              <dt>Despesas do arquivo</dt>
              <dd>{formatMinor(totals.expense)}</dd>
            </div>
          </dl>
        )}
        {reviewed.length > 0 && (
          <ol className="finance-import-rows">
            {items.map(
              (item, index) =>
                item.proposal && (
                  <li key={item.command.commandId}>
                    <strong>{item.proposal.review.description}</strong>
                    <span>
                      {rows[index]?.reference} ·{" "}
                      {item.confirmed
                        ? item.replayed
                          ? "Já registrado"
                          : "Confirmado"
                        : "A confirmar"}
                    </span>
                    <span>
                      {item.proposal.review.direction === "income"
                        ? "Receita"
                        : "Despesa"}{" "}
                      · {formatMinor(item.proposal.review.amountMinor!)} ·{" "}
                      {item.proposal.review
                        .date!.split("-")
                        .reverse()
                        .join("/")}
                    </span>
                    <span>
                      {item.proposal.review.accountName} ·{" "}
                      {item.proposal.review.visibility === "private"
                        ? "Privada"
                        : "Compartilhada"}{" "}
                      · {item.proposal.review.categoryName ?? "Sem categoria"}
                    </span>
                  </li>
                ),
            )}
          </ol>
        )}
        {ready && !complete && !uncertain && (
          <label className="finance-import-consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(event) => setConsent(event.target.checked)}
            />
            Revisei os lançamentos e confirmo a importação.
          </label>
        )}
        <div className="task-dialog-actions">
          <DialogCloseButton disabled={busy || uncertain}>
            {complete ? "Fechar" : "Cancelar"}
          </DialogCloseButton>
          {!complete &&
            (uncertain ? (
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void confirm()}
              >
                Verificar importação
              </button>
            ) : ready ? (
              <button
                type="button"
                className="primary-button"
                disabled={busy || !consent}
                onClick={() => void confirm()}
              >
                Confirmar importação
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                disabled={busy || !account || !rows.length}
                onClick={() => void prepare()}
              >
                Revisar importação
              </button>
            ))}
        </div>
      </div>
    </TaskCardDialog>
  );
}
