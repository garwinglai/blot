#!/usr/bin/env node
/**
 * apply-sql.mjs — apply a .sql file to the linked Supabase project via the
 * Management API (read-write). The Supabase MCP runs in read-only mode, so DDL
 * (CREATE OR REPLACE FUNCTION, migrations) goes through here instead.
 *
 * Usage: node scripts/apply-sql.mjs supabase/migrations/<file>.sql
 * Needs SUPABASE_ACCESS_TOKEN + NEXT_PUBLIC_SUPABASE_URL in .env.local.
 *
 * ⚠️ A REVOKED TOKEN LOOKS EXACTLY LIKE A BROKEN SCRIPT. The token still parses, still
 * carries the sbp_ prefix, and comes back as a bare 401 with no hint that the
 * CREDENTIAL is the problem. Meanwhile `supabase projects list` keeps working off the
 * CLI's separate keychain login, so the project looks perfectly reachable. That cost a
 * round trip with a migration sitting unapplied and a production insert failing on the
 * column it should have added, so the 401 now names its own cause.
 *
 * The CLI's keychain credential is NOT a substitute (tried: also 401 against this API),
 * and `supabase db push` wants the database password rather than a token. When this
 * token dies the two real options are minting a new one or the dashboard SQL editor —
 * both of which the error prints.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  readFileSync(resolve(__dirname, "..", ".env.local"), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const sqlPath = process.argv[2];
if (!sqlPath) { console.error("Usage: node scripts/apply-sql.mjs <file.sql>"); process.exit(1); }

const ref = (env.NEXT_PUBLIC_SUPABASE_URL || "").match(/https:\/\/([^.]+)\.supabase\.co/)?.[1];
if (!ref) { console.error("No project ref in NEXT_PUBLIC_SUPABASE_URL."); process.exit(1); }

const query = readFileSync(resolve(__dirname, "..", sqlPath), "utf8");

const token = env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error("No SUPABASE_ACCESS_TOKEN in .env.local. Create one at https://supabase.com/dashboard/account/tokens");
  process.exit(1);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query }),
});
const body = await res.text();

if (res.ok) {
  console.log(`Applied ${sqlPath} to ${ref}.`, body === "[]" ? "" : body);
  process.exit(0);
}

// ⚠️ SAY THAT THE TOKEN IS THE PROBLEM, because a bare "401" does not. `supabase projects list`
// keeps working off the CLI's own keychain login while this token is dead, so the project looks
// reachable and the script looks broken. It cost a round trip with a migration sitting unapplied.
// The CLI's credential is NOT a substitute: it is not a bearer token for this API (tried, 401).
if (res.status === 401) {
  console.error(
    "Apply failed (401): the SUPABASE_ACCESS_TOKEN in .env.local is revoked or expired.\n"
    + "  Mint a new one at https://supabase.com/dashboard/account/tokens and replace it,\n"
    + `  or paste the SQL into https://supabase.com/dashboard/project/${ref}/sql/new`,
  );
  process.exit(1);
}
console.error(`Apply failed (${res.status}):`, body);
process.exit(1);
