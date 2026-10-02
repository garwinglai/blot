#!/usr/bin/env node
/**
 * Run the deep read of a test account's website into business_facts (readBusinessFacts), the same
 * read a new signup gets, and print what it found. For the creative test set's real sites (Blot,
 * Allbirds); the fictional businesses are seeded by seedLocalServiceAccount.mjs.
 *
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/readSiteFacts.mjs --email garwing@blot.dev
 */
import { config as loadEnv } from "dotenv";
import { clients } from "./liveSession.mjs";
import { readFactsForUser } from "@/services/brand/readBusinessFacts";
import { loadBusinessFacts } from "@/services/brand/businessFacts";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterFor } from "@/lib/billing/credits";

loadEnv({ path: ".env.local" });
const { admin } = clients(process.env);
const i = process.argv.indexOf("--email");
const email = i >= 0 ? process.argv[i + 1] : null;
if (!email) throw new Error("--email is required");

const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const user = list?.users?.find((u) => u.email === email);
if (!user) throw new Error(`No user ${email}`);

const started = Date.now();
const startedAt = new Date().toISOString();
// Metered, comped: the cost lands in credit_ledger and nobody is charged.
const result = await runWithUsageMeter(meterFor({ userId: user.id, supabase: admin }, "facts_read", { comped: true }), () => readFactsForUser(admin, user.id));
const { data: spent } = await admin.from("credit_ledger").select("est_cost_usd").eq("user_id", user.id).gte("created_at", startedAt);
console.log(`spend $${(spent || []).reduce((a, r) => a + Number(r.est_cost_usd || 0), 0).toFixed(2)} (metered)`);
const { data: profile } = await admin.from("business_profiles").select("id").eq("user_id", user.id).maybeSingle();
const facts = await loadBusinessFacts(admin, { businessId: profile?.id });
console.log(JSON.stringify({ email, ...result, seconds: Math.round((Date.now() - started) / 1000), total: facts.length }));
for (const f of facts) console.log(`${f.kind.padEnd(15)} ${f.source.padEnd(13)} ${f.text}`);
