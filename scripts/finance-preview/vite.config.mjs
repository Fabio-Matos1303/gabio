import { fileURLToPath, URL } from "node:url";
const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
export default {
  resolve: {
    alias: [
      {
        find: "@gabio/contracts",
        replacement: path("../../packages/contracts/src/index.ts"),
      },
      {
        find: "@gabio/domain",
        replacement: path("../../packages/domain/src/index.ts"),
      },
      {
        find: /^react-dom(?=\/|$)/,
        replacement: path("../../apps/web/node_modules/react-dom"),
      },
      {
        find: /^react(?=\/|$)/,
        replacement: path("../../apps/web/node_modules/react"),
      },
    ],
  },
};
