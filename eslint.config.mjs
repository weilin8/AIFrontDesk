import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import { commentRule } from "./scripts/comment-rule.mjs";

export default defineConfig(
  globalIgnores([".context/", ".next/", "next-env.d.ts", "coverage/", "playwright-report/", "test-results/", "eval-results/"]),
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
    plugins: { source: { rules: { "no-comments": commentRule } } },
    rules: {
      "source/no-comments": "error",
      complexity: ["error", 10],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
);
