#!/usr/bin/env node
/**
 * Create the local-service test account the creative test set plays: a fictional kitchen and bath
 * remodeler that sells through free in-home consultations, so a local lead campaign with a street
 * address gets exercised. Set up like service-e2e@blot.dev, and safe to run twice.
 *
 * Also seeds business_facts for it and for Northgate Studio (service-e2e), neither of which has a
 * website to read: the facts are written the way the 2026-09-29 experiment's profiles were.
 *
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/seedLocalServiceAccount.mjs
 *
 * Remove it with: node scripts/reset-test-account.mjs local-e2e@blot.dev --full
 */
import { config as loadEnv } from "dotenv";
import { clients } from "./liveSession.mjs";
import { LOCAL_FACTS, NORTHGATE_FACTS } from "./testSetFacts.mjs";

loadEnv({ path: ".env.local" });
const { admin } = clients(process.env);
const EMAIL = "local-e2e@blot.dev";
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const find = (email) => list?.users?.find((u) => u.email === email);
let user = find(EMAIL);
if (!user) user = must(await admin.auth.admin.createUser({ email: EMAIL, email_confirm: true }), "create user").user;

const { data: credits } = await admin.from("user_credits").select("user_id").eq("user_id", user.id).maybeSingle();
if (!credits) must(await admin.from("user_credits").insert({ user_id: user.id, plan: "pro", subscription_status: "active", balance: 100000 }), "credits");

let { data: profile } = await admin.from("business_profiles").select("id").eq("user_id", user.id).maybeSingle();
if (!profile) {
  profile = must(await admin.from("business_profiles").insert({
    user_id: user.id, business_name: "Harbor Kitchen & Bath", industry: "Home Services", country: "US",
    business_description: "Harbor Kitchen & Bath designs and builds kitchen and bathroom remodels in Austin. Every project starts with a free in-home consultation and a fixed-price quote.",
    target_audience: "Austin homeowners aged 35 to 60 with a kitchen or bathroom that is 15 or more years old, planning to remodel in the next six months",
    address_line1: "2400 E Cesar Chavez St", city: "Austin", region: "TX", postal_code: "78702",
    facts_status: "ready",
  }).select("id").single(), "business profile");
  must(await admin.from("branding").insert({
    business_id: profile.id,
    brand_voice: ["Warm", "Plain-spoken", "Confident"],
    brand_colors: { primary: [{ hex: "#2F5D62" }], secondary: [{ hex: "#DFC7A2" }], neutral: [{ hex: "#FFFFFF" }] },
  }), "brand kit");
}

const { data: product } = await admin.from("products").select("id").eq("user_id", user.id).maybeSingle();
const productId = product?.id || must(await admin.from("products").insert({
  user_id: user.id, shopify_product_id: `manual-${Date.now()}`, title: "Kitchen Remodel", status: "active",
  product_type: "service", price_cents: 4800000, margin_percent: 30, currency: "USD", selected_for_import: true,
  description: "A full kitchen remodel: design, permits, cabinets, counters, and install, on a fixed-price quote. Most finish in 6 to 8 weeks.",
}).select("id").single(), "product").id;

async function seedFacts(userId, businessId, facts) {
  const { data: had } = await admin.from("business_facts").select("text").eq("business_id", businessId);
  const have = new Set((had || []).map((r) => r.text));
  const rows = facts.filter((f) => !have.has(f.text)).map((f) => ({ user_id: userId, business_id: businessId, kind: f.kind, text: f.text, source: "owner" }));
  if (rows.length) must(await admin.from("business_facts").insert(rows), "facts");
  await admin.from("business_profiles").update({ facts_status: "ready" }).eq("id", businessId);
  return rows.length;
}

const localAdded = await seedFacts(user.id, profile.id, LOCAL_FACTS);
const studio = find("service-e2e@blot.dev");
const { data: studioProfile } = studio ? await admin.from("business_profiles").select("id").eq("user_id", studio.id).maybeSingle() : { data: null };
const studioAdded = studioProfile ? await seedFacts(studio.id, studioProfile.id, NORTHGATE_FACTS) : 0;

console.log(JSON.stringify({ email: EMAIL, userId: user.id, productId, localFacts: localAdded, northgateFacts: studioAdded }));
