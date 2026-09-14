import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals"),
  {
    // Flat config only lints extensions a block names. Without this every .jsx
    // file is skipped silently with exit code 0.
    files: ["src/**/*.{js,jsx,mjs}"],
    rules: {
      // next/core-web-vitals does not enable this, so a reference to an
      // undefined name builds clean and only fails in the browser.
      "no-undef": "error",

      // Webpack resolves a missing named import to `undefined` instead of
      // failing the build, so the error only surfaces at runtime.
      "import/named": "error",

      // Cosmetic rules left off so they do not bury real errors.
      // no-img-element stays off for the ad templates, which render through
      // Puppeteer where next/image does not apply.
      "@next/next/no-img-element": "off",
      "react/no-unescaped-entities": "off",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "_archive/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
