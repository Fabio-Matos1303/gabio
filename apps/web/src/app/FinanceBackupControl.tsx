import { useEffect, useRef, useState } from "react";
import { GatewayError, type AppGateway } from "../lib/app-gateway.js";
import { downloadSharedFinanceBackup } from "../lib/finance-shared-backup.js";
import { TaskIcon } from "./TaskIcon.js";
import "../finance-sharing.css";

export function FinanceBackupControl({
  gateway,
  active,
  disabled,
}: {
  gateway: AppGateway;
  active: boolean;
  disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  useEffect(() => {
    generation.current++;
    setBusy(false);
    pending.current = false;
    setNotice(null);
    return () => {
      generation.current++;
    };
  }, [gateway, active]);
  if (!gateway.exportSharedFinance) return null;
  async function download() {
    if (pending.current || disabled || !active) return;
    const request = generation.current;
    pending.current = true;
    setBusy(true);
    setNotice(null);
    try {
      if (!navigator.onLine)
        throw new GatewayError("Conecte-se à internet para gerar o backup.");
      const result = await gateway.exportSharedFinance!();
      if (request !== generation.current) return;
      downloadSharedFinanceBackup(result);
      setNotice(
        "Backup compartilhado gerado. Guarde o arquivo em local protegido.",
      );
    } catch (error) {
      if (request === generation.current)
        setNotice(
          error instanceof GatewayError
            ? error.message
            : "Não foi possível gerar um backup válido. Tente novamente.",
        );
    } finally {
      if (request === generation.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section
      className="settings-card finance-backup-settings"
      aria-labelledby="shared-backup-title"
    >
      <div className="settings-card-heading">
        <div>
          <p className="eyebrow">Finanças</p>
          <h2 id="shared-backup-title">Backup da casa</h2>
        </div>
        <TaskIcon name="download" />
      </div>
      <p>
        Exporte compras, cotas, acertos e correções da casa. Contas e movimentos
        privados ficam fora do arquivo. Previsões e orçamentos do planejamento
        também não fazem parte deste backup.
      </p>
      <button
        type="button"
        className="secondary-button"
        disabled={disabled || busy || !active}
        onClick={() => void download()}
      >
        {busy ? "Gerando backup…" : "Baixar backup compartilhado"}
      </button>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
