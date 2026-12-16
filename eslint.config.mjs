import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Most images here are base64 data URLs from Gemini, blob: URLs or remote avatars,
      // which next/image can't optimize, so plain <img> is the right choice.
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Files from an editor extension's tooling, not part of the app
    ".github/modernize/**",
  ]),
]);

export default eslintConfig;
