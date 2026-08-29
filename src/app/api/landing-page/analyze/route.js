/**
 * POST /api/landing-page/analyze — read one landing page and store the result.
 *
 * Body: { url, productId?, objective?, forceFresh? }
 *
 * ⚠️ THE READ, THE STORE AND THE TWO CONTEXT LOADS ALL LIVE IN pageAuditStore NOW, because this
 * route stopped being the only place that wants them. The campaign build and the chat re-read tool
 * do the same four things, and a second copy of "what counts as this user's product record" is how
 * the panel and the build end up comparing a page against different prices.
 *
 * ⚠️ THIS SURFACE NEVER REUSES A STORED READ. The owner clicked Analyze; handing them a report
 * from last Tuesday because the words match would be answering a different question from the one
 * the button asks. Reuse belongs where the read is a step inside something else.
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
import { storeAudit, loadAuditBusiness, loadAuditProduct, typicalOrder } from "@/services/analysis/onDemand/pageAuditStore";

// A cold PageSpeed pass can run to 35s, on top of two Firecrawl scrapes and a vision call.
export const maxDuration = 300;

/**
 * Re-exported so the existing unit test keeps its import, and because this is where anyone
 * reading the analyze route would go looking for it. The definition lives with the product load
 * it belongs to.
 */
export { typicalOrder };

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
    loadAuditProduct(supabase, user.id, productId),
    loadAuditBusiness(supabase, user.id),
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

    const data = await storeAudit({
      supabase,
      userId: user.id,
      audit: result,
      productId: product?.id || null,
      objective: objective || null,
    });

    // The read succeeded and only the write failed. Hand back the analysis rather than losing work
    // the user already paid for; it just won't be in their history. storeAudit has already swept
    // the pictures, which were uploaded against a row that now does not exist.
    if (!data) {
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
