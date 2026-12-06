import { fileURLToPath, URL } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
export default {
  root,
  resolve: {
    alias: {
      "@supabase/supabase-js": fileURLToPath(
        new URL(
          "../apps/web/node_modules/@supabase/supabase-js/dist/index.mjs",
          import.meta.url,
        ),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["scripts/test-finance-planning-api.test.ts"],
    maxWorkers: 1,
  },
};
