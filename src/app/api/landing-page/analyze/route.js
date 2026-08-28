/**
 * POST /api/landing-page/analyze — read one landing page and store the result.
 *
 * Body: { url, productId?, objective?, forceFresh? }
 *
 * ⚠️ THE METER SCOPE IS WHAT MAKES THE SCRAPE BILLABLE, and it is easy to leave off because
 * nothing fails without it. scrapeLandingPage calls recordScrapeUsage, which debits against the
 * AMBIENT meter in AsyncLocalStorage — with no scope open it finds none, the two Firecrawl page
 * charges silently vanish, and an audit costs us money at no charge with a completely normal
 * looking response. The LLM call passes its meter explicitly on top of this.
 *
 * ⚠️ A DEAD LINK IS NOT BILLED FOR THE READ IT NEVER DID. auditLandingPage returns before the model
 * call on a 404, so the row is written with status 'dead' and only the scrape is charged.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterForLLM } from "@/lib/billing/credits";
import { auditLandingPage } from "@/services/analysis/onDemand/auditLandingPage";
import { deletePageShots } from "@/services/analysis/onDemand/pageShots";

// A cold PageSpeed pass can run to 35s, on top of two Firecrawl scrapes and a vision call.
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The real lock. The client pre-flight is UX only and can be bypassed.
  const broke = await outOfCreditsResponse(user.id, supabase);
  if (broke) return broke;

  const { url, productId, objective, forceFresh } = await request.json().catch(() => ({}));
  if (typeof url !== "string" || !url.trim()) {
    return NextResponse.json({ error: "Enter the address of the page you want me to look at." }, { status: 400 });
  }

  // ⚠️ THE PRODUCT COMES FROM THE RECORD, NEVER FROM THE CLIENT. The entire value of the match
  // check is catching "your record says $34.95, the page says $37.00" — a price posted by the
  // browser could be anything, and one read off the page would simply agree with the page.
  // ⚠️ THE BRAND KIT WAS LOADED FOR CHAT AND NOT FOR THE AUDIT, which is how the one surface whose
  // whole job is judging a page ended up as the only one that did not know whose business it was.
  // Live on blot.dev that produced "put $59/month on the first screen" for a SaaS free trial —
  // right for a checkout, wrong for a trial signup, and unknowable from a price and an objective.
  const [product, business] = await Promise.all([
    loadProduct(supabase, user.id, productId),
    loadBusiness(supabase, user.id),
  ]);

  try {
    const result = await runWithUsageMeter(
      { userId: user.id, supabase, action: "page_audit" },
      () => auditLandingPage({
        url,
        product,
        business,
        objective: typeof objective === "string" && objective.trim() ? objective.trim() : null,
        meter: meterForLLM({ userId: user.id, supabase }, "page_audit"),
        forceFresh: !!forceFresh,
        // ⚠️ CANCELLING HAS TO STOP THE SPENDING, NOT JUST THE WAITING. Next aborts this when the
        // browser drops the connection, which is exactly what the panel's Cancel button does. Passed
        // down to the vision call — the expensive half — so a cancelled read stops costing money
        // instead of running to completion for a report nobody will see.
        abortSignal: request.signal,
        // ⚠️ THE CALLER'S CLIENT, NOT THE ADMIN ONE. Every path in the page-shots bucket starts
        // with the owner's user id and the bucket's RLS checks exactly that, so writing through
        // their own session is what makes a wrong folder impossible rather than merely unlikely.
        storage: { supabase, userId: user.id },
      }),
    );

    const { data, error } = await supabase
      .from("landing_page_audits")
      .insert({
        user_id: user.id,
        product_id: product?.id || null,
        url: result.url,
        objective: objective || null,
        status: result.status,
        error: result.error,
        verdict: result.verdict,
        summary: result.summary,
        findings: result.findings,
        working: result.working,
        speed: result.speed,
        screenshot_url: result.screenshot_url,
        platform: result.platform,
        third_party: result.third_party || [],
        page_type: result.page_type,
        shot_paths: result.shot_paths,
        content_hash: result.content_hash,
      })
      .select()
      .single();

    // The read succeeded and only the write failed. Hand back the analysis rather than losing work
    // the user already paid for; it just won't be in their history.
    if (error) {
      console.error("[landing-page/analyze] insert failed:", error.message);
      // The pictures were uploaded against a row that now does not exist, so nothing will ever
      // reference them and the 30-day prune (which walks rows) can never find them. Sweep now.
      if (result.shot_paths) await deletePageShots([result.shot_paths], { supabase });
      return NextResponse.json({
        audit: { ...result, id: null, shot_paths: null, created_at: new Date().toISOString() },
        unsaved: true,
      });
    }

    return NextResponse.json({ audit: data });
  } catch (err) {
    console.error("[landing-page/analyze] failed:", err.message);
    return NextResponse.json({ error: "I couldn't finish reading that page. Try again in a moment." }, { status: 500 });
  }
}

/**
 * Who the owner is, from their own brand profile.
 *
 * ⚠️ ONLY THE FIELDS THAT CHANGE A PAGE JUDGMENT. The brand kit also carries colours, fonts and
 * assets, none of which say anything about whether a page converts — and every field shipped is
 * tokens spent on the one call that already sends fourteen screenshots.
 *
 * Null rather than an empty object when the profile is blank, so the brief omits the block entirely
 * instead of asking the model to reason from an empty JSON object.
 */
async function loadBusiness(supabase, userId) {
  const { data } = await supabase
    .from("business_profiles")
    .select("business_name, business_description, industry, target_audience")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const business = {
    name: data.business_name || null,
    what_they_do: data.business_description || null,
    industry: data.industry || null,
    who_they_sell_to: data.target_audience || null,
  };
  return Object.values(business).some(Boolean) ? business : null;
}

/** The product record, or null. Scoped to the caller, so an id belonging to someone else is a miss. */
async function loadProduct(supabase, userId, productId) {
  if (!productId || !UUID_RE.test(productId)) return null;
  const { data } = await supabase
    .from("products")
    .select("id, title, price_cents, product_type, aov_cents, aov_source")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  /**
   * ⚠️ SENDING THE ENTRY PRICE WITHOUT THE TYPICAL ORDER MADE THE CHEAPEST OPTION LOOK LIKE THE
   * ANSWER. nomohaus.com's record holds $37 as the single-unit price and $99 as the typical order.
   * Handed only the $37, Blot decided the buy box should lead with it and recommended changing the
   * default away from the three-pack: a change that would drag the typical order back toward $37.
   */
  return {
    id: data.id,
    selling: data.title || null,
    what_it_is: data.product_type || null,
    price: data.price_cents != null ? `$${(data.price_cents / 100).toFixed(2)}` : null,
    typical_order: typicalOrder(data.aov_cents, data.aov_source),
  };
}

/**
 * What a customer actually spends, AND WHERE THAT NUMBER CAME FROM.
 *
 * ⚠️ A BARE NUMBER IN A JSON BLOB HAS NO STANDING, AND THAT IS WHY IT KEPT LOSING. Seven runs on
 * nomohaus.com opened with "default the buy box to Buy 1 at $37" — the last one arguing from general
 * sticker-shock reasoning, against a $99 typical order sitting right there in the context. A model
 * weighing a well-known conversion principle against an unlabelled field will take the principle
 * every time, and it is not wrong to: nothing said the field was anything more than a preference.
 *
 * This is the same fix the speed section already uses. A Lighthouse simulation and 28 days of real
 * Chrome visitors are both "a number of seconds" until you say which is which, so `source` travels
 * with every reading and the read never presents a prediction as a measurement. Money deserves the
 * same care.
 *
 * ⚠️ AND THE TWO SOURCES ARE NOT EQUALLY STRONG, SO THEY DO NOT GET THE SAME SENTENCE.
 * `shopify_basket` is computed from real paid orders containing this product. `user_manual` is the
 * owner typing it in — not a measurement, but the highest-authority source this system has by
 * design: syncProductBasketAovs refuses to overwrite it, because they may know about bundles and
 * pricing we cannot see. Either way it beats a guess about what a stranger's visitors do. Anything
 * else gets the bare figure and no claim at all.
 */
export function typicalOrder(aovCents, source) {
  if (aovCents == null) return null;
  const amount = `$${(aovCents / 100).toFixed(2)}`;
  if (source === "shopify_basket") {
    return `${amount}, the average order total across their real paid orders containing this product`;
  }
  if (source === "user_manual") return `${amount}, the figure the owner entered themselves`;
  return amount;
}
