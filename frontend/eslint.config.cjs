const { defineConfig } = require("eslint/config");

const eslintJsPkg = require("@eslint/js");
const eslintJs = eslintJsPkg.default ?? eslintJsPkg;

const tseslintPkg = require("typescript-eslint");
const tseslint = tseslintPkg.default ?? tseslintPkg;

const reactHooksPkg = require("eslint-plugin-react-hooks");
const reactHooks = reactHooksPkg.default ?? reactHooksPkg;

const reactRefreshPkg = require("eslint-plugin-react-refresh");
const reactRefresh = reactRefreshPkg.default ?? reactRefreshPkg;

const globalsPkg = require("globals");
const globals = globalsPkg.default ?? globalsPkg;

module.exports = defineConfig(
  { ignores: ["dist/**", "build/**", "node_modules/**", "eslint.config.*"] },

  eslintJs.configs.recommended,
  tseslint.configs.recommended,

  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,

      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],

      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  }
);