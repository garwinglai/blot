/**
 * POST /api/brand-kit/derive-feedstock
 *
 * On-demand LLM derivation of the angle-feedstock fields (pain_points,
 * use_cases, brand_story, positioning_notes, brand_voice_examples)
 * from already-scraped content stored on the user's branding row +
 * any review excerpts the caller passes in.
 *
 * Two-step:
 *   1. Run deriveBrandFeedstock against scraped_pages + reviews
 *   2. Merge with existing brand-kit values + save (idempotent via
 *      brand-kit POST)
 *
 * Caller (the BrandKitPanel "Auto-fill from website" button OR the
 * import-brand pipeline) gets back the merged result + which fields
 * were populated by this run.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { meterForLLM } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import {
  deriveBrandFeedstock,
  mergeFeedstock,
} from "@/services/firecrawl/deriveBrandFeedstock";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Firecrawl pages + an LLM pass. Ungated until now.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;

    // Load the user's branding + business row
    const { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("id, business_name, industry, scraped_pages_snapshot")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!businessProfile) {
      return NextResponse.json({ error: "Business profile not found" }, { status: 404 });
    }

    const { data: branding } = await supabase
      .from("branding")
      .select("scraped_pages, pain_points, use_cases, brand_story, positioning_notes, brand_voice_examples, restricted_topics")
      .eq("business_id", businessProfile.id)
      .maybeSingle();

    let body = {};
    try {
      body = await request.json();
    } catch {
      // Tolerate empty body — caller may invoke without overrides
      body = {};
    }

    const scrapedPages = Array.isArray(body.scraped_pages) && body.scraped_pages.length > 0
      ? body.scraped_pages
      : _normalizeScraped(branding?.scraped_pages);
    const reviewExcerpts = Array.isArray(body.review_excerpts) ? body.review_excerpts : [];

    if ((!scrapedPages || scrapedPages.length === 0) && reviewExcerpts.length === 0) {
      return NextResponse.json(
        {
          derived: { declined: true, decline_reason: "no scraped content available — re-import the website first" },
          updated: false,
        },
        { status: 200 },
      );
    }

    // Derive — meter its LLM call (router reads the ALS store).
    const derived = await runWithUsageMeter(
      meterForLLM({ userId: user.id, supabase }, "brand"),
      () =>
        deriveBrandFeedstock({
          brand_name: businessProfile.business_name || null,
          industry: businessProfile.industry || null,
          scraped_pages: scrapedPages,
          review_excerpts: reviewExcerpts,
        }),
    );

    if (derived.declined) {
      return NextResponse.json({ derived, updated: false });
    }

    // Merge with existing (never clobber user-entered values)
    const merged = mergeFeedstock(branding || {}, derived);

    // Save (preserves restricted_topics — never derived)
    const { error: updateErr } = await supabase
      .from("branding")
      .update({
        pain_points: merged.pain_points,
        use_cases: merged.use_cases,
        brand_story: merged.brand_story,
        positioning_notes: merged.positioning_notes,
        brand_voice_examples: merged.brand_voice_examples,
        updated_at: new Date().toISOString(),
      })
      .eq("business_id", businessProfile.id);

    if (updateErr) {
      console.error("[derive-feedstock] update failed:", updateErr.message);
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      derived,
      merged,
      updated: true,
    });
  } catch (err) {
    console.error("[derive-feedstock] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to derive feedstock" },
      { status: 500 },
    );
  }
}

/**
 * Normalize scraped_pages from various shapes the branding row may
 * hold (sometimes an array of strings, sometimes [{ url, markdown }]).
 */
function _normalizeScraped(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === "string") return { url: null, markdown: entry };
      if (entry && typeof entry === "object") {
        return {
          url: entry.url || entry.source_url || null,
          markdown: entry.markdown || entry.content || entry.text || null,
        };
      }
      return null;
    })
    .filter((p) => p && p.markdown);
}

// Exported for tests
export const __test__ = { _normalizeScraped };
