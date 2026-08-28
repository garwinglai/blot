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
    // Flat config only lints extensions a block actually names. Without this
    // EVERY .jsx in the project was skipped with "no matching configuration" —
    // silently, exit code 0 — so `npm run lint` was passing on the component
    // layer without ever reading it.
    files: ["src/**/*.{js,jsx,mjs}"],
    rules: {
      // next/core-web-vitals does not enable this, so a reference to something
      // that does not exist shipped clean and only failed in the browser. That
      // is how `setOptimisticProductImagesResolved` survived a dead-code
      // removal and crashed chat on send. Zero violations across src today.
      "no-undef": "error",

      // The same failure one level out: importing a name the module does not
      // export. Webpack resolves it to `undefined` rather than failing, so it
      // builds clean, lints clean, passes 6743 tests, and throws
      // "speedCauses is not a function" the moment the panel renders — which is
      // exactly what shipped. Tests did not catch it because they import the
      // helper module directly and never the component that consumes it.
      // Zero violations across src today.
      "import/named": "error",

      // Deferred, not accepted: turning .jsx linting on surfaced ~150
      // pre-existing findings. These two are cosmetic and dominate the noise,
      // so they are off until someone does the sweep on purpose rather than
      // burying a real error under them. no-img-element is also arguably
      // correct to keep off for the ad templates, which render through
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
