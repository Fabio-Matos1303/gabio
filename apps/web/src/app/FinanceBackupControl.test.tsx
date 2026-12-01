import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppGateway } from "../lib/app-gateway.js";
import { FinanceBackupControl } from "./FinanceBackupControl.js";
import { downloadSharedFinanceBackup } from "../lib/finance-shared-backup.js";
vi.mock("../lib/finance-shared-backup.js", () => ({
  downloadSharedFinanceBackup: vi.fn(),
}));
describe("shared backup control", () => {
  it("downloads only after an explicit request", async () => {
    const exportSharedFinance = vi.fn().mockResolvedValue({});
    render(
      <FinanceBackupControl
        gateway={{ exportSharedFinance } as unknown as AppGateway}
        active
        disabled={false}
      />,
    );
    expect(exportSharedFinance).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar backup compartilhado" }),
    );
    await screen.findByText(/Backup compartilhado gerado/);
    expect(downloadSharedFinanceBackup).toHaveBeenCalledOnce();
  });
  it("discards an export returned after leaving the panel", async () => {
    vi.mocked(downloadSharedFinanceBackup).mockClear();
    let resolve!: (data: unknown) => void;
    const gateway = {
      exportSharedFinance: () =>
        new Promise((r) => {
          resolve = r;
        }),
    } as unknown as AppGateway;
    const view = render(
      <FinanceBackupControl gateway={gateway} active disabled={false} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar backup compartilhado" }),
    );
    view.rerender(
      <FinanceBackupControl
        gateway={gateway}
        active={false}
        disabled={false}
      />,
    );
    resolve({});
    await waitFor(() => expect(screen.getByRole("button")).toBeDisabled());
    expect(downloadSharedFinanceBackup).not.toHaveBeenCalled();
  });
  it("reports failure without downloading and supports retry", async () => {
    const exportSharedFinance = vi
      .fn()
      .mockRejectedValue(new Error("synthetic"));
    render(
      <FinanceBackupControl
        gateway={{ exportSharedFinance } as unknown as AppGateway}
        active
        disabled={false}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar backup compartilhado" }),
    );
    await screen.findByText(/Não foi possível gerar/);
    expect(screen.getByRole("button")).toBeEnabled();
  });
});
