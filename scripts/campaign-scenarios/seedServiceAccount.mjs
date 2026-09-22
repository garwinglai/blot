#!/usr/bin/env node
/**
 * Create the service-business test account the scenarios play: a fictional studio that
 * sells a one-off shoot through booked calls, so lead campaigns, close rates and a lead's
 * worth get exercised. Set up like research-e2e@blot.dev: confirmed, on an active plan
 * with credits, one business, one brand kit, one product. Safe to run twice.
 *
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/seedServiceAccount.mjs
 *
 * Remove it with: node scripts/reset-test-account.mjs service-e2e@blot.dev --full
 */
import { config as loadEnv } from "dotenv";
import { clients } from "./liveSession.mjs";

loadEnv({ path: ".env.local" });
const { admin } = clients(process.env);
const EMAIL = "service-e2e@blot.dev";
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
let user = list?.users?.find((u) => u.email === EMAIL);
if (!user) user = must(await admin.auth.admin.createUser({ email: EMAIL, email_confirm: true }), "create user").user;

const { data: credits } = await admin.from("user_credits").select("user_id").eq("user_id", user.id).maybeSingle();
if (!credits) must(await admin.from("user_credits").insert({ user_id: user.id, plan: "pro", subscription_status: "active", balance: 100000 }), "credits");

let { data: profile } = await admin.from("business_profiles").select("id").eq("user_id", user.id).maybeSingle();
if (!profile) {
  profile = must(await admin.from("business_profiles").insert({
    user_id: user.id, business_name: "Northgate Studio", industry: "Professional Services", country: "US",
    business_description: "Northgate Studio shoots product photos and short ad videos for direct-to-consumer brands. Clients ship their products in, book a shoot day, and get 40 edited images and 6 short videos back in a week.",
    target_audience: "Founders of DTC brands doing $50k to $200k a month who run their own Meta ads and need fresh ad creative every month",
  }).select("id").single(), "business profile");
  must(await admin.from("branding").insert({
    business_id: profile.id,
    brand_voice: ["Direct", "Warm", "Practical"],
    brand_voice_examples: ["Your ads are tired. Your product isn't.", "Ship us the product, get a month of ad creative back in seven days."],
    value_props: ["40 edited images and 6 short videos from one shoot day", "Delivered in 7 days", "Shot for Meta placements, not catalog pages"],
    pain_points: ["Ad creative wears out every few weeks", "Freelancers deliver late and off-brand", "Agencies charge retainers for creative they reuse"],
  }), "brand kit");
}

const { data: product } = await admin.from("products").select("id").eq("user_id", user.id).maybeSingle();
const productId = product?.id || must(await admin.from("products").insert({
  user_id: user.id, shopify_product_id: `manual-${Date.now()}`, title: "Ad Creative Shoot", status: "active",
  product_type: "service", price_cents: 180000, margin_percent: 55, currency: "USD",
  /**
   * ⚠️ WITHOUT THIS THE PLAN PIPELINE CANNOT SEE THE PRODUCT AND THE BUILD NEVER COMPLETES.
   * loadProducts filters on it, so the strategist's context came back with zero products,
   * the budget cascade had nothing to price, and the emit bailed `missing_economics` on a
   * row carrying a $1,800 price and a 55% margin — three times, telling the owner to say
   * "build it" again each time. Every real creation path (Shopify import, onboarding,
   * tutorial scrape) sets it; only this fixture did not, so the one business type it seeds
   * could approve its ads and never get a campaign.
   */
  selected_for_import: true,
  description: "One shoot day: 40 edited product images and 6 short vertical videos, shot for Meta ads, delivered in 7 days.",
}).select("id").single(), "product").id;

console.log(JSON.stringify({ email: EMAIL, userId: user.id, productId }));
