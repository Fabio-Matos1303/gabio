import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
const confirmation = {
  commandId: "50000000-0000-4000-8000-000000000001",
  proposalId: "50000000-0000-4000-8000-000000000002",
  confirmationHash: "a".repeat(64),
};
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://synthetic.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "synthetic-public-key");
});
afterEach(() => vi.unstubAllEnvs());
describe("financial confirmation errors", () => {
  it.each([
    ["40001", "version conflict", "conflict"],
    ["42501", "permission denied", "conflict"],
    ["22023", "finance confirmation expired", "conflict"],
    ["22023", "unexpected server rejection", "generic"],
    ["PGRST003", "pool timeout", "generic"],
  ])("classifies %s / %s as %s", async (code, message, kind) => {
    rpc.mockResolvedValue({ data: null, error: { code, message } });
    const { SupabaseGateway } = await import("./supabase-gateway.js");
    await expect(
      new SupabaseGateway().confirmFinanceCommand(confirmation),
    ).rejects.toMatchObject({ kind });
    expect(rpc).toHaveBeenLastCalledWith("confirm_finance_command", {
      command_id: confirmation.commandId,
      proposal_id: confirmation.proposalId,
      confirmation_hash: confirmation.confirmationHash,
    });
  });
});
