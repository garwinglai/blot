/**
 * POST /api/landing-page/analyze — read one landing page and store the result.
 *
 * Body: { url, productId?, objective?, forceFresh? }
 *
 * The store and the context loads live in pageAuditStore, shared with the campaign build and the
 * chat re-read tool, so every surface compares a page against the same product record.
 *
 * This surface never reuses a stored read. The owner clicked Analyze, so they get a fresh read.
 *
 * ⚠️ runWithUsageMeter is what bills the scrape. scrapeLandingPage calls recordScrapeUsage, which
 * debits the ambient AsyncLocalStorage meter. With no scope open the Firecrawl charges silently
 * vanish. The LLM call passes its meter explicitly on top of this.
 *
 * A dead link is not billed for the model read. auditLandingPage returns before the model call on
 * a 404, so the row is written with status 'dead' and only the scrape is charged.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterForLLM } from "@/lib/billing/credits";
import { auditLandingPage } from "@/services/analysis/onDemand/auditLandingPage";
import { storeAudit, loadAuditBusiness, loadAuditProduct, typicalOrder } from "@/services/analysis/onDemand/pageAuditStore";

// A cold PageSpeed pass can run to 35s, on top of two Firecrawl scrapes and a vision call.
export const maxDuration = 300;

/** Re-exported for the unit test. The definition lives in pageAuditStore with the product load. */
export { typicalOrder };

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The real lock. The client pre-flight is UX only and can be bypassed.
  const broke = await spendGate(user, supabase);
  if (broke) return broke;

  const { url, productId, objective, forceFresh } = await request.json().catch(() => ({}));
  if (typeof url !== "string" || !url.trim()) {
    return NextResponse.json({ error: "Enter the address of the page you want me to look at." }, { status: 400 });
  }

  // ⚠️ The product comes from the record, never from the client. The match check exists to catch
  // "your record says $34.95, the page says $37.00", and a client-posted price could be anything.
  // The business is loaded so the audit knows what kind of business it is judging. A SaaS trial
  // page and a checkout need different advice.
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
        // Next aborts this when the browser drops the connection, which is what the panel's Cancel
        // button does. Passed down to the vision call so a cancelled read stops spending.
        abortSignal: request.signal,
        // ⚠️ The caller's client, not the admin one. Page-shots bucket paths start with the owner's
        // user id and the bucket's RLS checks exactly that, so a wrong folder is impossible.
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
