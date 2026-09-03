/**
 * researchRunStore — the ONE place `competitor_research_runs` is written and read.
 *
 * Two surfaces produce a run: claimLead, handing over work already paid for
 * before the account existed, and the Research panel. Both want the same three
 * things — the creative mirrored somewhere durable, the payload normalised, and
 * a subject key that stacks the run into a thread — and the first of them would
 * happily grow all three inline in its own file. A second copy is how the panel
 * and the claim end up disagreeing about what a subject is.
 *
 * ⚠️ THIS MODULE DOES NOT DECIDE WHO A COMPETITOR IS. services/onboarding/
 * competitorResearch.js owns the search, the gates and the read. This is
 * storage, mirroring, and deletion.
 *
 * ⚠️ META'S CREATIVE URLS EXPIRE AND THAT IS WHY THE MIRROR IS NOT OPTIONAL.
 * fbcdn links are signed and die within days, which was fine while research was
 * ephemeral and is not fine the moment there is a history list. A run opened
 * three weeks later would keep its prose and its Ad Library links and lose every
 * picture — which, for a report whose argument IS the ads, is most of the value.
 * lib/research/thumbnailStore.js already solved this for favourited ads; a
 * metered run the owner deliberately triggered is the same human-paced action,
 * not the browse traffic that policy was written to keep out of the bucket.
 */

import { storeCreativeThumbnail } from "@/lib/research/thumbnailStore";
import { subjectKey } from "@/lib/ads/research/researchSubject";
import { rowsFromResearch } from "./researchRows";
import { researchFromRows } from "./researchPayload";

/**
 * ⚠️ THE JSONB COLUMNS ARE STILL WRITTEN, AND THEY ARE NO LONGER READ.
 * `brands` / `keywords` / `winners` / `market` are a rollback lane, not a source
 * of truth: reverting this deploy has to find its data where it left it. They
 * hold the DISPLAYED ads only, the way they always did, so they are also the one
 * shape that cannot answer the questions the tables were added for. The
 * migration that drops them is the one that ends this comment.
 */
const CHILD_TABLES = [
  ["competitor_research_terms", "terms"],
  ["competitor_research_brands", "brands"],
  ["competitor_research_ads", "ads"],
  ["competitor_research_findings", "findings"],
];

const MAX_ROWS = 50;
/** How many expired runs one panel open is allowed to clean up. See prune. */
const PRUNE_BATCH = 5;
export const RETENTION_DAYS = 30;

/**
 * How many thumbnails are pulled at once.
 *
 * ⚠️ A POOL, NOT Promise.all, AND NOT A LOOP. A five-brand run mirrors 25
 * images: sequentially that is the better part of ten seconds bolted onto the
 * end of a run the owner is already waiting on, and all at once it is 25
 * simultaneous fetches at Meta's CDN plus 25 uploads at ours. Six keeps the
 * added wall time near a second without either side seeing a burst.
 */
const MIRROR_CONCURRENCY = 6;

/** Only the small poster travels — never the full-resolution original, never video. */
async function mirrorAd(supabase, userId, runId, ad) {
  const source = ad?.creative_thumb_url || ad?.creative_image_url;
  if (!source) return ad;
  const stored = await storeCreativeThumbnail(supabase, userId, {
    // Scoped by run so deleting one run cannot take another run's copy of the
    // same ad. storeCreativeThumbnail strips slashes, so the run id is part of
    // the filename rather than a folder.
    key: `research-${String(runId).replace(/-/g, "")}-${ad.id}`,
    imageUrl: source,
  });
  if (!stored) return ad;
  return {
    ...ad,
    creative_thumb_url: stored.url,
    // ⚠️ THE PATH RIDES ALONG SO DELETION HAS SOMETHING TO WALK. Same reasoning
    // as landing_page_audits.shot_paths: nothing else walks the bucket, so a
    // blob whose path we did not keep is an orphan forever.
    creative_thumb_path: stored.path,
  };
}

/** Every brand's displayed ads, mirrored, with the payload otherwise untouched. */
async function mirrorBrands(supabase, userId, runId, brands) {
  const jobs = [];
  for (const [bi, brand] of (brands || []).entries()) {
    for (const [ai, ad] of (brand.ads || []).entries()) jobs.push({ bi, ai, ad });
  }

  const out = (brands || []).map((b) => ({ ...b, ads: [...(b.ads || [])] }));
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      // Best-effort per ad: one dead CDN link costs one picture, never the run.
      out[job.bi].ads[job.ai] = await mirrorAd(supabase, userId, runId, job.ad).catch(() => job.ad);
    }
  }
  await Promise.all(Array.from({ length: Math.min(MIRROR_CONCURRENCY, jobs.length) }, worker));
  return out;
}

/**
 * Store one completed run.
 *
 * ⚠️ THE ID IS MINTED HERE, BEFORE THE INSERT. The mirror needs a run id to
 * scope its filenames by, and the row cannot hand one over until it exists. So
 * the id comes first, the pictures are copied under it, and the row is written
 * once with the rewritten urls already in it — rather than insert, mirror,
 * update, and leave a window where the row points at links that are dying.
 *
 * @param {Object} args.research - what researchCompetitors returned
 * @returns {Promise<Object|null>} the stored row, or null (never throws)
 */
export async function storeResearchRun({
  supabase,
  userId,
  research,
  subject,
  productId = null,
  namedCompetitors = [],
  country = "US",
  source = "panel",
  status = "ok",
  durationMs = null,
}) {
  if (!supabase || !userId || !research) return null;

  const id = crypto.randomUUID();
  const brands = await mirrorBrands(supabase, userId, id, research.brands);

  /**
   * ⚠️ THE ROWS ARE BUILT BEFORE THE PARENT IS WRITTEN, because the parent
   * carries their counts. Deriving brand_count and ad_count from the payload
   * instead would count ads the mapping is about to reject, and the history list
   * would promise a slate the report cannot show.
   */
  const rows = rowsFromResearch({ runId: id, userId, research: { ...research, brands } });
  if (rows.dropped) {
    console.warn(`[researchRunStore] ${rows.dropped} ad(s) had no id or no usable start date`);
  }

  /**
   * ⚠️ KEPT ONLY. `rows.brands` carries the discarded advertisers now, and
   * counting them here would report a 1-rival run as 71 rivals in the history
   * list and in every downstream read of brand_count.
   */
  const keptCount = rows.brands.filter((b) => b.status !== "discarded").length;

  const { data, error } = await supabase
    .from("competitor_research_runs")
    .insert({
      id,
      brand_count: keptCount,
      ad_count: rows.ads.length,
      duration_ms: Number.isInteger(durationMs) ? durationMs : null,
      user_id: userId,
      product_id: productId || null,
      subject,
      subject_key: subjectKey(subject),
      named_competitors: namedCompetitors,
      country,
      status,
      keywords: research.keywords || (research.keyword ? [research.keyword] : []),
      brands,
      market: research.market || null,
      read: research.read || null,
      winners: research.winners || [],
      source,
    })
    .select()
    .single();

  if (error) {
    console.error("[researchRunStore] insert failed:", error.message);
    // The row is what makes the blobs reachable, so blobs without one are dead
    // weight. Same recoverable order as the audit prune, in reverse.
    await removeRunThumbnails(supabase, null, brands);
    return null;
  }

  /**
   * ⚠️ THE CHILDREN GO IN AFTER THE PARENT AND ALL OR NOTHING. Every child row
   * carries a foreign key to this run, so the parent has to exist first; and a
   * run whose brands landed but whose ads did not is a report that renders three
   * rivals with no creative, which is worse than no report. PostgREST gives us
   * no transaction across four inserts, so the compensation is explicit: drop
   * the run, let the cascade take whatever did land, and report the failure.
   */
  for (const [table, key] of CHILD_TABLES) {
    if (!rows[key].length) continue;
    const { error: childError } = await supabase.from(table).insert(rows[key]);
    if (!childError) continue;

    console.error(`[researchRunStore] ${table} insert failed:`, childError.message);
    await removeRunThumbnails(supabase, null, brands);
    await supabase.from("competitor_research_runs").delete().eq("id", id).eq("user_id", userId);
    return null;
  }

  return data;
}

/**
 * One run, rebuilt from its rows into the payload every surface already reads.
 *
 * ⚠️ FOUR QUERIES IN PARALLEL, NOT A NESTED SELECT. PostgREST can embed children
 * in one request, but it applies its row cap per embedded collection — a five
 * rival run with thirty ads each is 150 ads, and a silent truncation at the
 * default would show a rival's slate as smaller than it is with no error to
 * catch. Explicit selects with explicit limits fail loudly instead.
 *
 * @returns {Promise<Object|null>} the run row with the payload merged onto it
 */
const MAX_ADS_PER_RUN = 2000;

export async function loadResearchRun(supabase, userId, run) {
  if (!run?.id) return null;

  const scoped = (table, limit) => supabase
    .from(table)
    .select("*")
    .eq("run_id", run.id)
    .eq("user_id", userId)
    .limit(limit);

  const [terms, brands, ads, findings] = await Promise.all([
    scoped("competitor_research_terms", 50),
    scoped("competitor_research_brands", 50),
    scoped("competitor_research_ads", MAX_ADS_PER_RUN),
    scoped("competitor_research_findings", 100),
  ]);

  const failed = [terms, brands, ads, findings].find((r) => r.error);
  if (failed) {
    console.error("[researchRunStore] load failed:", failed.error.message);
    return null;
  }

  return {
    ...run,
    ...researchFromRows({
      run,
      terms: terms.data || [],
      brands: brands.data || [],
      ads: ads.data || [],
      findings: findings.data || [],
    }),
  };
}

/**
 * Every mirrored poster in a run's payload, removed in as few calls as possible.
 *
 * ⚠️ ONE REQUEST PER BATCH, NOT ONE PER FILE. removeStoredThumbnail deletes a
 * single object, and a run holds up to 25 — so the obvious loop is 25 sequential
 * round trips to storage for one deleted run, and the retention sweep multiplies
 * that by every expired run it finds. Supabase's remove() takes an array, which
 * turns the whole sweep into a handful of calls.
 *
 * Best-effort and never throws: a poster that outlives its row costs storage,
 * and a throw here would cost the caller its response.
 */
const REMOVE_BATCH = 100;

/**
 * @param {string|null} runId — read the paths from the ad rows. The normal case.
 * @param {Array|null} [fallbackBrands] — the in-memory payload, for the one
 *   moment no rows exist yet: a parent or child insert that failed and left
 *   posters already mirrored under a run id that is about to be deleted.
 */
export async function removeRunThumbnails(supabase, runId, fallbackBrands = null) {
  let paths = [];

  if (runId) {
    const { data, error } = await supabase
      .from("competitor_research_ads")
      .select("thumb_path")
      .eq("run_id", runId)
      .not("thumb_path", "is", null)
      .limit(MAX_ADS_PER_RUN);
    if (error) console.warn("[researchRunStore] thumb lookup failed:", error.message);
    paths = (data || []).map((r) => r.thumb_path).filter(Boolean);
  }

  // ⚠️ THE JSONB IS STILL THE FALLBACK, AND HAS TO BE UNTIL IT IS DROPPED. A run
  // written before the tables existed has its paths nowhere else, and deleting
  // its row without them would orphan every poster it owns.
  if (!paths.length && fallbackBrands) {
    paths = (fallbackBrands || [])
      .flatMap((b) => b?.ads || [])
      .map((a) => a?.creative_thumb_path)
      .filter(Boolean);
  }

  if (!paths.length) return;
  for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
    try {
      await supabase.storage.from("assets").remove(paths.slice(i, i + REMOVE_BATCH));
    } catch { /* a stray object is cheap and harmless */ }
  }
}

/**
 * Drop this owner's expired runs, pictures included.
 *
 * ⚠️ BLOBS BEFORE ROWS, for the reason the landing-page prune spells out: a blob
 * deleted whose row survives costs one picture on one old report and the next
 * pass takes the row anyway, while a row deleted whose blob survives costs
 * storage forever. Best-effort throughout — a failed prune must never cost
 * someone their history list.
 */
export async function pruneResearchRuns(supabase, userId) {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: expired, error } = await supabase
    .from("competitor_research_runs")
    .select("id, brands")
    .eq("user_id", userId)
    .lt("created_at", cutoff)
    /**
     * ⚠️ A SMALL BATCH, BECAUSE THIS RUNS ON THE PANEL'S CRITICAL PATH. The list
     * route awaits the sweep before it answers, so whatever this deletes is time
     * the owner spends looking at a skeleton. Fifty expired runs at up to 25
     * posters each is 1,250 objects to remove before anyone sees anything.
     * A few per open still converges — expiries arrive one day at a time, not in
     * heaps — and it caps what the worst open can cost.
     */
    .limit(PRUNE_BATCH);

  if (error) {
    console.warn("[researchRunStore] prune lookup failed:", error.message);
    return;
  }
  if (!expired?.length) return;

  for (const row of expired) await removeRunThumbnails(supabase, row.id, row.brands);

  /**
   * ⚠️ THE CHILDREN GO WITH IT, AND POSTGRES DOES THAT, NOT THIS. Every child
   * table references the run `on delete cascade`, so deleting the parent takes
   * its terms, brands, ads and findings with it in one statement. Deleting them
   * here as well would be four more round trips to do what the database has
   * already promised.
   */
  const { error: delError } = await supabase
    .from("competitor_research_runs")
    .delete()
    .eq("user_id", userId)
    .in("id", expired.map((r) => r.id));
  if (delError) console.warn("[researchRunStore] prune failed:", delError.message);
}
