#!/usr/bin/env node
/**
 * dogfood-magic-link.mjs
 *
 * Mint a one-time magic sign-in link for the dogfood account so a headless
 * browser (gstack browse) can authenticate against the LIVE app for QA.
 * Prints the action_link to stdout — nothing else. Single-use, short-lived.
 * A localhost redirect prints a /auth/dev-login link instead (signs in on the dev server).
 *
 * Usage:
 *   node scripts/dogfood-magic-link.mjs [email] [redirect]
 *   (defaults: garwing@blot.dev, https://blot.dev/home)
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "..", ".env.local");
const env = Object.fromEntries(
  readFileSync(envPath, "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SECRET_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}

const email = process.argv[2] || "garwing@blot.dev";
const redirectTo = process.argv[3] || "https://blot.dev/home";

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
const { data, error } = await supabase.auth.admin.generateLink({
  type: "magiclink",
  email,
  options: { redirectTo },
});

if (error) {
  console.error("generateLink failed:", error.message);
  process.exit(1);
}

// A localhost redirect goes through the dev-only /auth/dev-login, which signs in on the server:
// the action_link signs in through the URL hash, which the local app never reads.
const target = new URL(redirectTo);
if (target.hostname === "localhost") {
  const local = new URL("/auth/dev-login", target.origin);
  local.searchParams.set("token_hash", data.properties.hashed_token);
  console.log(local.toString());
} else {
  console.log(data.properties.action_link);
}
