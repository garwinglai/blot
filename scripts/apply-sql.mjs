#!/usr/bin/env node
/**
 * apply-sql.mjs — apply a .sql file to the linked Supabase project via the
 * Management API (read-write). The Supabase MCP runs in read-only mode, so DDL
 * (CREATE OR REPLACE FUNCTION, migrations) goes through here instead.
 *
 * Usage: node scripts/apply-sql.mjs supabase/migrations/<file>.sql
 * Needs SUPABASE_ACCESS_TOKEN + NEXT_PUBLIC_SUPABASE_URL in .env.local.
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

const token = env.SUPABASE_ACCESS_TOKEN;
const ref = (env.NEXT_PUBLIC_SUPABASE_URL || "").match(/https:\/\/([^.]+)\.supabase\.co/)?.[1];
if (!token || !ref) { console.error("Missing SUPABASE_ACCESS_TOKEN or project ref."); process.exit(1); }

const query = readFileSync(resolve(__dirname, "..", sqlPath), "utf8");

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query }),
});
const body = await res.text();
if (!res.ok) { console.error(`Apply failed (${res.status}):`, body); process.exit(1); }
console.log(`Applied ${sqlPath} to ${ref}.`, body === "[]" ? "" : body);
process.exit(0);
