import { sharedFinanceBackupSchema } from "@gabio/contracts";

export function downloadSharedFinanceBackup(input: unknown) {
  const backup = sharedFinanceBackupSchema.parse(input);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
  );
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `gabio-financeiro-casa-${backup.exportedAt.slice(0, 10)}.json`;
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
