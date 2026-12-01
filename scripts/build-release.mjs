import { spawnSync } from "node:child_process";
import process from "node:process";

// Release builds explicitly enable the reviewed financial module. Development
// still defaults to the task edition unless VITE_TASKS_MVP=false is selected.
const args = process.argv.includes("--web")
  ? ["--filter", "@gabio/web", "build"]
  : ["-r", "--if-present", "build"];
const result = spawnSync("pnpm", args, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    VITE_TASKS_MVP: "false",
    VITE_TELEGRAM_ENABLED: "false",
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
