export function FinanceSaveState({
  busy,
  uncertain,
  onRetry,
}: {
  busy: boolean;
  uncertain: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="task-dialog-fields">
      <p role="status">
        {busy ? "Salvando…" : "Ainda não foi possível verificar o salvamento."}
      </p>
      {uncertain && (
        <div className="task-dialog-actions sharing-actions">
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={onRetry}
          >
            Verificar salvamento
          </button>
        </div>
      )}
    </div>
  );
}
