/**
 * POST /api/brand-kit/gap-fill
 *
 * Runs after brand import + Shopify hydration complete.
 * Fills empty brand fields (voice, typography, audience, etc.) using
 * business context + Shopify product data as supplementary input.
 * Best-effort — failures never block onboarding.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { generateTextWithFallback } from "@/lib/ai/core";
import { meterForLLM } from "@/lib/billing/credits";
import { hasCompletedOnboarding, spendGate } from "@/lib/billing/creditGate";
import { parseJsonFromResponse } from "@/lib/utils/jsonParser";
import { VOICE_SPECTRUMS } from "@/data/brandOptions";

const TYPOGRAPHY_OPTIONS = ["Serif", "Sans-Serif", "Modern", "Bold", "Minimal", "Playful", "Technical", "Hand-drawn"];

/** Fields we check for gaps */
const BRAND_GAPS = ["brand_voice", "typography_styles", "words_to_avoid", "value_props", "tagline"];
const BUSINESS_GAPS = ["target_audience"];

function isEmpty(val) {
  if (val == null) return true;
  if (typeof val === "string") return !val.trim();
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === "object") return Object.keys(val).length === 0;
  return false;
}

function buildGapFillPrompt(missingFields, business, products) {
  const lines = [`Business: ${business.business_name || "Unknown"}`];
  if (business.industry) lines.push(`Industry: ${business.industry}`);
  if (business.business_description) lines.push(`Description: ${business.business_description}`);

  if (products.length > 0) {
    lines.push(`\nProducts (${products.length}):`);
    for (const p of products) {
      const price = p.price_cents ? ` — $${(p.price_cents / 100).toFixed(2)}` : "";
      lines.push(`- ${p.title}${price}${p.product_type ? ` (${p.product_type})` : ""}`);
    }
  }

  lines.push(`\nFill in ONLY the following missing brand fields. Return valid JSON with only these keys:`);

  const schema = {};

  if (missingFields.includes("target_audience")) {
    lines.push(`- target_audience: 1-2 sentence description of their ideal customer`);
    schema.target_audience = "string";
  }
  if (missingFields.includes("typography_styles")) {
    lines.push(`- typography_hints: pick 1-3 from [${TYPOGRAPHY_OPTIONS.join(", ")}]`);
    schema.typography_hints = "[1-3 labels]";
  }
  if (missingFields.includes("brand_voice")) {
    lines.push(`- voice: pick one per spectrum:`);
    for (const s of VOICE_SPECTRUMS) {
      lines.push(`    ${s.label}: ${s.options.join(" | ")}`);
    }
    schema.voice = `{ ${VOICE_SPECTRUMS.map(s => `"${s.label}": "option"`).join(", ")} }`;
  }
  if (missingFields.includes("words_to_avoid")) {
    lines.push(`- words_to_avoid: 3-8 words/phrases that feel off-brand`);
    schema.words_to_avoid = "[strings]";
  }
  if (missingFields.includes("value_props")) {
    lines.push(`- value_props: 3-5 key benefits/differentiators`);
    schema.value_props = "[strings]";
  }
  if (missingFields.includes("tagline")) {
    lines.push(`- tagline: short brand slogan (infer from their messaging)`);
    schema.tagline = "string";
  }

  lines.push(`\nOutput valid JSON only: ${JSON.stringify(schema)}`);
  lines.push(`Infer from business context, product data, industry norms, and pricing tier.`);
  lines.push(`IMPORTANT: Only fill fields you can confidently infer. Return null for any field where you lack sufficient context — do NOT fabricate.`);

  return lines.join("\n");
}

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  // ⚠️ THE GATE AND THE COMP ANSWER DIFFERENT QUESTIONS. `comped` below decides
  // who PAYS (onboarding is on us); this decides whether the work RUNS. Someone
  // who signed up, abandoned onboarding and came back on day nine has had their
  // week, and comped work is still our money.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

  try {
    // Fetch business profile + branding
    const { data: bp } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, business_description, target_audience")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!bp) {
      return NextResponse.json({ skipped: true, reason: "no_business_profile" });
    }

    const { data: branding } = await supabase
      .from("branding")
      .select("id, brand_voice, typography_styles, words_to_avoid, value_props, tagline")
      .eq("business_id", bp.id)
      .single();

    if (!branding) {
      return NextResponse.json({ skipped: true, reason: "no_branding_record" });
    }

    // Identify gaps
    const missingFields = [];
    for (const f of BRAND_GAPS) {
      if (isEmpty(branding[f])) missingFields.push(f);
    }
    for (const f of BUSINESS_GAPS) {
      if (isEmpty(bp[f])) missingFields.push(f);
    }

    if (missingFields.length === 0) {
      console.log("[Gap Fill] Skipped: all fields populated");
      return NextResponse.json({ skipped: true, reason: "all_populated" });
    }

    console.log(`[Gap Fill] Fields missing: ${missingFields.join(", ")}`);

    // Fetch Shopify products for supplementary context
    const { data: shopifyProducts } = await supabase
      .from("products")
      .select("title, product_type, price_cents")
      .eq("user_id", user.id)
      .limit(10);

    const products = shopifyProducts || [];
    console.log(`[Gap Fill] Shopify products available: ${products.length}`);

    // AI call to fill gaps
    const prompt = buildGapFillPrompt(missingFields, bp, products);
    const { text } = await generateTextWithFallback("fast", {
      system: "You fill in missing brand profile fields based on business context and product data. Only fill fields you can confidently infer — return null for fields where you lack sufficient context. Output valid JSON only.",
      prompt,
      maxTokens: 1024,
      // Free while the user is still onboarding, for the same reason the brand
      // import is: a new account has to land on its full TRIAL_GRANT.
      // Server flag, not a request body field — see hasCompletedOnboarding.
      meter: meterForLLM({ userId: user.id, supabase }, "brand", {
        comped: !(await hasCompletedOnboarding(user.id, supabase)),
      }),
    });

    const filled = parseJsonFromResponse(text, "Gap fill");
    const filledFields = [];

    // Validation helpers
    const isStringArray = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === "string" && s.trim());
    const validVoiceOptions = new Set(VOICE_SPECTRUMS.flatMap((s) => s.options));
    const validTypography = new Set(TYPOGRAPHY_OPTIONS);

    // Apply to branding
    const brandingUpdate = {};
    if (filled.voice && typeof filled.voice === "object" && missingFields.includes("brand_voice")) {
      const values = Object.values(filled.voice).filter((v) => typeof v === "string" && validVoiceOptions.has(v));
      if (values.length > 0) {
        brandingUpdate.brand_voice = values;
        filledFields.push("brand_voice");
      }
    }
    if (isStringArray(filled.typography_hints) && missingFields.includes("typography_styles")) {
      const valid = filled.typography_hints.filter((t) => validTypography.has(t));
      if (valid.length > 0) {
        brandingUpdate.typography_styles = ["styles", ...valid];
        filledFields.push("typography_styles");
      }
    }
    if (isStringArray(filled.words_to_avoid) && missingFields.includes("words_to_avoid")) {
      brandingUpdate.words_to_avoid = filled.words_to_avoid.map((w) => String(w).slice(0, 100));
      filledFields.push("words_to_avoid");
    }
    if (isStringArray(filled.value_props) && missingFields.includes("value_props")) {
      brandingUpdate.value_props = filled.value_props.map((v) => String(v).slice(0, 500));
      filledFields.push("value_props");
    }
    if (typeof filled.tagline === "string" && filled.tagline.trim() && missingFields.includes("tagline")) {
      brandingUpdate.tagline = filled.tagline.slice(0, 200);
      filledFields.push("tagline");
    }

    // Apply to business profile
    const businessUpdate = {};
    if (typeof filled.target_audience === "string" && filled.target_audience.trim() && missingFields.includes("target_audience")) {
      businessUpdate.target_audience = filled.target_audience.slice(0, 500);
      filledFields.push("target_audience");
    }

    // Save updates
    const saves = [];
    if (Object.keys(brandingUpdate).length > 0) {
      saves.push(supabase.from("branding").update(brandingUpdate).eq("id", branding.id));
    }
    if (Object.keys(businessUpdate).length > 0) {
      saves.push(supabase.from("business_profiles").update(businessUpdate).eq("id", bp.id));
    }
    await Promise.all(saves);

    console.log(`[Gap Fill] Fields filled: ${filledFields.join(", ") || "none"}`);
    return NextResponse.json({ success: true, filled: filledFields });
  } catch (err) {
    console.error("[Gap Fill] AI call failed:", err.message);
    return NextResponse.json({ skipped: true, reason: "error", error: err.message });
  }
}
