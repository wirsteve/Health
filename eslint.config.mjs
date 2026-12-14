import next from "eslint-config-next";

const config = [
  ...next,
  {
    ignores: [".next/**", "node_modules/**", "coverage/**", "playwright-report/**", "test-results/**", "public/vendor/**", "drizzle/**"],
  },
  {
    // Deterministic core must stay pure: no DB, network, LLM or framework imports.
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/db/*", "@/server/*", "@/integrations/*", "next/*", "react", "pg", "drizzle-orm*"], message: "src/core must stay pure (no IO). See ARCHITECTURE.md." },
          ],
        },
      ],
    },
  },
];

export default config;
