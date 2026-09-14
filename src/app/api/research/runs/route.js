/**
 * GET /api/research/runs — this owner's competitor research, newest first.
 *
 * ⚠️ The prune lives here, and that is the whole retention mechanism. The panel
 * tells the owner their research is kept for 30 days, so something has to make
 * that true. Doing it on read means no cron and no new infrastructure, and it is
 * correct for everyone who ever opens the panel. Deliberately best-effort: a
 * failed delete must never cost someone their history list. Same shape as
 * /api/landing-page/audits, on purpose — two retention mechanisms that behave
 * differently would be two promises to keep.
 *
 * A light projection. The list needs a label, a date and enough to say how big
 * the set was. It does not need thirty full reports with their brands, their ads
 * and their prose — that is megabytes of jsonb to draw a dropdown. The detail
 * route loads one when it is opened.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  loadResearchRun, pruneResearchRuns, RETENTION_DAYS,
} from "@/services/research/researchRunStore";
import { researchStream } from "@/services/research/runResearch";
import { deriveSubject } from "@/lib/ads/research/researchSubject";
import { cleanKeywords } from "@/lib/ads/research/researchKeywords";
import {
  COMPETITOR_RESEARCH_ENABLED,
  COMPETITOR_RESEARCH_OFF_MESSAGE,
} from "@/lib/ads/research/competitorResearchEnabled";
import { spendGate } from "@/lib/billing/creditGate";

// Three rounds of Ad Library searches, five advertiser libraries, four model
// calls and up to 25 thumbnail copies. Comfortably past the default.
export const maxDuration = 300;

// ⚠️ brand_count is a column, not a read through the market blob — pulling it out
// of `market.brands` would de-TOAST fifty jsonb documents to draw a dropdown
// that shows one number.
const LIST_FIELDS =
  "id, subject, subject_key, product_id, country, status, source, keywords,"
  + " brand_count, ad_count, duration_ms, created_at";
const MAX_ROWS = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAMED = 5;

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await pruneResearchRuns(supabase, user.id);

  // ⚠️ Always bounded. An unbounded .select() truncates at 1000 rows with no
  // error, so the limit is what makes "newest 50" a decision rather than an
  // accident of PostgREST's default.
  const { data, error } = await supabase
    .from("competitor_research_runs")
    .select(LIST_FIELDS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);

  if (error) {
    console.error("[research/runs] list failed:", error.message);
    return NextResponse.json({ error: "Couldn't load your past research." }, { status: 500 });
  }

  const runs = data || [];

  /**
   * ⚠️ The newest run travels in full, and only the newest. The id the detail
   * call needs only exists once the list has answered, so fetching it separately
   * costs two round trips in series. The panel opens on the newest run almost
   * every time, so sending it here collapses that to one call for the case that
   * actually happens.
   *
   * It is one row, not thirty: the projection above still exists precisely so
   * the list does not carry every report's ads and prose. Picking an older run
   * from the history is a normal detail fetch.
   */
  let latest = null;
  if (runs[0]?.id) {
    const { data: newest } = await supabase
      .from("competitor_research_runs")
      .select("*")
      .eq("id", runs[0].id)
      .eq("user_id", user.id)
      .maybeSingle();
    // ⚠️ The payload is rebuilt from rows, not read off the row. The jsonb
    // columns still exist and still hold the displayed five, so returning the
    // row as-is would silently keep serving the old shape and the old counts.
    latest = newest ? await loadResearchRun(supabase, user.id, newest) : null;
  }

  return NextResponse.json({ runs, latest, retentionDays: RETENTION_DAYS });
}

/**
 * POST /api/research/runs — run new research, streaming progress as it works.
 *
 * ⚠️ The response is a stream of JSON lines, not JSON. A run takes 40 to 120
 * seconds and the search terms Blot picks are the thing worth watching, so the
 * body is newline-delimited events ending in exactly one `{done, run}` or
 * `{error}`. See services/research/runResearch.js for why errors travel in the
 * body rather than in a status.
 *
 * ⚠️ The gates run before the stream opens. Auth, credit and validation
 * failures are ordinary status codes because nothing has been flushed yet, and
 * a 402 in particular has to stay a 402 — the out-of-credits modal reads the
 * status, not the body.
 */
export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  /**
   * ⚠️ The server refuses, not just the panel. Hiding the tab while this route
   * still spends is a cosmetic fix — a stale tab, a bookmarked deep link or a
   * direct POST would all still run a paid search. 503 rather than 404 because
   * the route exists and will answer again. See competitorResearchEnabled.js.
   */
  if (!COMPETITOR_RESEARCH_ENABLED) {
    return NextResponse.json({ error: COMPETITOR_RESEARCH_OFF_MESSAGE }, { status: 503 });
  }

  // The real lock. Any client-side pre-flight is UX only and can be bypassed.
  const broke = await spendGate(user, supabase);
  if (broke) return broke;

  const body = await request.json().catch(() => ({}));
  const productId = UUID_RE.test(body?.productId || "") ? body.productId : null;
  const country = typeof body?.country === "string" && body.country.length === 2
    ? body.country.toUpperCase()
    : "US";

  /**
   * ⚠️ Only the page id is trusted, and even it is only a string. These come
   * from our own /companies lookup, but a POST body is a POST body: anything
   * shaped like a competitor could arrive here. The id is all that reaches the
   * Ad Library, and the name is only ever displayed.
   */
  const named = (Array.isArray(body?.competitors) ? body.competitors : [])
    .map((c) => ({
      page_id: String(c?.page_id || "").replace(/[^0-9]/g, ""),
      page_name: String(c?.page_name || "").slice(0, 120),
    }))
    .filter((c) => c.page_id)
    .slice(0, MAX_NAMED);

  /**
   * ⚠️ Cleaned with the same rules the field uses, not trusted. Each keyword is
   * one paid Ad Library call, so the cap is a spend limit rather than a tidiness
   * rule — and a client that trims differently, or does not exist, must not be
   * able to hand us twenty phrases to search.
   */
  const keywords = cleanKeywords(body?.keywords);

  // Scoped to the caller, so a product id belonging to someone else is a miss
  // rather than a leak.
  const { data: product } = productId
    /**
     * ⚠️ The type and description come too, because the title is often two words.
     * "flower service" tells the term picker the trade and nothing else; the
     * description is where "installations for weddings and events" lives, and
     * that is what separates a florist from a flower delivery service.
     */
    ? await supabase.from("products").select("id, title, product_type, description").eq("id", productId)
      .eq("user_id", user.id).maybeSingle()
    : { data: null };

  if (productId && !product) {
    return NextResponse.json({ error: "That product isn't in your catalogue." }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("business_profiles").select("business_name").eq("user_id", user.id).maybeSingle();

  const subject = deriveSubject({
    named,
    productTitle: product?.title || null,
    businessName: profile?.business_name || null,
  });

  const stream = researchStream({ supabase, user, product, named, keywords, country, subject });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      // Proxies that buffer would defeat the whole point of streaming this.
      "X-Accel-Buffering": "no",
    },
  });
}
