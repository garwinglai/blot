#!/usr/bin/env node
/**
 * shopify-token-probe.mjs — prove a Shopify Admin API token works against
 * Blot's REAL code paths, before any connect UI gets built.
 *
 * Usage (run from the repo root). Either give it the two keys the connect modal
 * asks for, which is the path a real merchant takes:
 *
 *   SHOPIFY_TEST_SHOP=yourstore.myshopify.com \
 *   SHOPIFY_TEST_CLIENT_ID=xxx \
 *   SHOPIFY_TEST_SECRET=xxx \
 *   npx vite-node --config vitest.config.js scripts/shopify-token-probe.mjs
 *
 * or hand it a token you already have:
 *
 *   SHOPIFY_TEST_SHOP=yourstore.myshopify.com \
 *   SHOPIFY_TEST_TOKEN=shpat_xxx \
 *   npx vite-node --config vitest.config.js scripts/shopify-token-probe.mjs
 *
 * ⚠️ THE KEYS COME FROM THE ENVIRONMENT, NEVER AN ARGUMENT AND NEVER A FILE.
 * A token on the command line lands in shell history and in `ps` output for
 * every other user on the box. Set it inline on the command as shown above so
 * it dies with the process, and never paste it into a chat, a commit, or an
 * issue. If it does leak, delete the app in the Dev Dashboard — that is the
 * only real revocation.
 *
 * This imports the same modules the product uses (`createShopifyClient`,
 * `fetchProducts`, `fetchRevenueOverview`), so a pass here means the connect
 * flow is a UI problem and nothing more. It is read-only: every call is a GET
 * or a GraphQL query, nothing is written to the store.
 *
 * It also deliberately probes the three things I expect to be wrong, so they
 * surface here instead of in front of a customer:
 *   1. `read_analytics` is not in Shopify's documented scope list.
 *   2. `read_orders` grants 60 days, but fetchRevenueOverview asks for 90.
 *   3. REST vs GraphQL split, on an API version pinned to 2024-10.
 */

import {
  createShopifyClient,
  mintShopifyToken,
  describeTokenError,
} from "@/services/integrations/shopify";
import { fetchProducts } from "@/services/shopify/products";
import { fetchRevenueOverview } from "@/services/shopify/revenue";

const shop = process.env.SHOPIFY_TEST_SHOP;
const clientId = process.env.SHOPIFY_TEST_CLIENT_ID;
const clientSecret = process.env.SHOPIFY_TEST_SECRET;

if (!shop || (!process.env.SHOPIFY_TEST_TOKEN && !(clientId && clientSecret))) {
  console.error("Set SHOPIFY_TEST_SHOP, plus either the two keys or a token. See the header of this file.");
  process.exit(1);
}

// Minting first is the point: it exercises the exact grant the connect modal
// runs, so a pass here means the modal will work for this store.
let token = process.env.SHOPIFY_TEST_TOKEN;
if (!token) {
  try {
    const minted = await mintShopifyToken({ shop, clientId, clientSecret });
    token = minted.accessToken;
    console.log(`\n✓ Keys accepted. Granted scopes: ${minted.scope || "(none reported)"}`);
  } catch (e) {
    console.error(`\n✗ Shopify refused the keys: ${describeTokenError(e?.reason)}`);
    console.error(`  (${e?.message})`);
    process.exit(1);
  }
}

const ok = (m) => console.log(`  ✓ ${m}`);
const bad = (m) => console.log(`  ✗ ${m}`);
const line = (t) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 58 - t.length))}`);

// Never print the token. Enough to confirm you pasted the one you meant.
console.log(`\nShop:  ${shop}`);
console.log(`Token: ${token.slice(0, 6)}…${token.slice(-4)} (${token.length} chars)`);

let failures = 0;

line("1. Does the token authenticate at all?");
let shopInfo = null;
try {
  const client = createShopifyClient(shop, token);
  const { shop: s } = await client.getShop();
  shopInfo = s;
  ok(`${s.name} — ${s.plan_name} plan, ${s.currency}, ${s.myshopify_domain}`);
  ok("This is exactly what the OAuth callback stores. Same shape, same fields.");
} catch (e) {
  bad(`getShop failed: ${e.message}`);
  bad("A 401 here means the token is wrong or was revoked. Nothing below will work.");
  failures++;
}

line("2. Products (goal 1) — read_products, GraphQL");
try {
  const { products } = await fetchProducts(shop, token, 10);
  ok(`${products.length} products returned`);
  for (const p of products.slice(0, 3)) {
    const v = p.variants?.[0];
    console.log(`      • ${p.title} — ${v?.price ?? "?"} (cost: ${v?.unitCost?.amount ?? "not set"})`);
  }
  if (products.length && !products.some((p) => p.variants?.[0]?.unitCost?.amount)) {
    bad("No unitCost on any variant. Margin math will fall back to guesses.");
  }
} catch (e) {
  bad(`fetchProducts failed: ${e.message}`);
  failures++;
}

line("3. Orders + attribution (goals 3 and 4) — read_orders, REST");
try {
  const rev = await fetchRevenueOverview(shop, token, 90);
  ok(`${rev.orderCount} paid orders, revenue ${rev.revenue}, AOV ${rev.aov}`);

  // The 60-vs-90 trap: we asked for 90 days. read_orders only grants 60, with
  // no error. If the oldest order is pinned near 60 days, the window is capped
  // and every AOV number computed from it is quietly wrong.
  const dates = (rev.paidOrders || []).map((o) => new Date(o.created_at)).filter((d) => !isNaN(d));
  if (dates.length) {
    const oldestDays = Math.round((Date.now() - Math.min(...dates)) / 86400000);
    console.log(`      oldest order in the window: ${oldestDays} days ago (we asked for 90)`);
    if (oldestDays <= 62) {
      bad(`CAPPED AT ~60 DAYS. This is the read_orders limit, silently truncating the 90d AOV.`);
      bad(`Fix: request read_all_orders (needs Shopify approval) or make the window 60.`);
    } else {
      ok("Window is not capped — this store has read_all_orders or enough history.");
    }
  }

  const withAttr = (rev.paidOrders || []).filter((o) => o.landing_site || o.referring_site);
  console.log(`      orders carrying attribution: ${withAttr.length}/${rev.paidOrders?.length ?? 0}`);
  if (withAttr[0]) console.log(`      example referrer: ${withAttr[0].referring_site || "(direct)"}`);
} catch (e) {
  bad(`fetchRevenueOverview failed: ${e.message}`);
  if (/403/.test(e.message)) bad("403 usually means read_orders was not granted.");
  failures++;
}

line("4. ShopifyQL — the scope I think is wrong");
try {
  const client = createShopifyClient(shop, token);
  const r = await client.graphql(
    `query { shopifyqlQuery(query: "FROM sales SHOW total_sales SINCE -30d") { __typename } }`,
  );
  if (r?.data?.shopifyqlQuery) ok("ShopifyQL answered — analytics scope is fine on this store.");
  else bad("ShopifyQL returned nothing. analytics.js degrades, so this is survivable.");
} catch (e) {
  bad(`ShopifyQL failed: ${e.message}`);
  bad("Expected. `read_analytics` is not in Shopify's documented scope list.");
  bad("Not fatal — analytics.js already handles this path. Drop the scope or use read_reports.");
}

line("Verdict");
if (failures === 0) {
  console.log("  Token works against Blot's real code. The connect flow is now just UI.");
} else {
  console.log(`  ${failures} core check(s) failed — fix those before building the UI.`);
}
console.log(
  shopInfo
    ? "\n  Nothing was written to the store. Every call above was read-only.\n"
    : "\n  Could not reach the store.\n",
);
