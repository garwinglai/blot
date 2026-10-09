/**
 * Can these numbers be believed at all?
 *
 * ⚠️ THIS EXISTS BECAUSE A LIVE CAMPAIGN REPORTED 14 LEADS WHILE THE DATABASE
 * HELD ZERO NEW ACCOUNTS. Every number downstream — cost per result, the funnel,
 * the profit verdict, the grade itself — is arithmetic on a result count. When
 * the event behind that count is not the thing it claims to be, the arithmetic
 * is flawless and the answer is fiction, and nothing in the read says so.
 *
 * An agency's first question about a client's dashboard is not "how is the cost
 * per lead", it is "is this measuring anything". Blot never asked it. This asks
 * it once, deterministically, and hands the answer to the analyst as a fact.
 *
 * ⚠️ IT NEVER WITHHOLDS THE GRADE. An owner with a broken pixel still needs to
 * hear that their CPM is four times normal — a delivery read does not touch
 * conversions. What they must not get is a confident profit verdict computed
 * from button clicks. So the verdict here is a CAVEAT, not a gate.
 */

import { getPixelEventDaily } from "@/services/meta/pixelDaily";
import { canonicalEvent, labelEvent } from "@/lib/ads/plan/optimizationEventLabels";
import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { eventsFromVolumes, mappingState, unmappedEvents, standardEventVolumes, findStoredMap } from "@/lib/ads/pixel/pixelEventMap";

/**
 * Meta's promoted_object spelling where it differs from ours.
 *
 * ⚠️ ONE ENTRY AND IT MATTERS. Meta returns INITIATED_CHECKOUT on the ad set
 * while its own pixel event, and every list on our side, says InitiateCheckout.
 * Without the alias the lookup misses and a perfectly healthy checkout campaign
 * gets reported as bidding for an event that has never fired.
 */
const META_EVENT_ALIASES = Object.freeze({ INITIATEDCHECKOUT: "INITIATE_CHECKOUT" });

/** Meta's event code in the spelling the pixel volumes are keyed by. */
function ourEvent(code) {
  if (!code) return null;
  return META_EVENT_ALIASES[canonicalEvent(code)] || String(code).toUpperCase();
}

/** "act_123" and "123" are the same account. */
function sameAccount(a, b) {
  const strip = (v) => String(v || "").replace(/^act_/, "");
  return !!a && !!b && strip(a) === strip(b);
}

/**
 * What this campaign actually bids for, read off the LIVE ad sets.
 *
 * Never off Blot's stored plan: an imported campaign has no plan, and a campaign
 * edited in Ads Manager has one that lies. The ad set is the only place the
 * truth lives.
 */
function promotedEvent(fresh) {
  const opts = (fresh?.adSetSummaries || []).map((as) => as.optimization).filter(Boolean);
  const conv = opts.find((o) => o.event_code) || null;
  return {
    eventCode: conv?.event_code || null,
    customEventStr: conv?.custom_event_str || null,
    pixelId: conv?.pixel_id || opts.find((o) => o.pixel_id)?.pixel_id || null,
  };
}

/**
 * The pixel's 28-day event counts + the owner's answers about what they mean.
 *
 * Reads through the same cache the strategist plans on, so the analyst and the
 * planner can never disagree about what a pixel records. Never throws: a failed
 * read returns nulls, which every state below treats as "unknown", never as
 * "nothing fired".
 */
async function loadPixelReading({ adminClient, userId, accessToken, accountId, pixelId }) {
  try {
    const { data: rows } = await adminClient
      .from("user_integrations")
      .select("id, ad_account_id, metadata")
      .eq("user_id", userId)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      // ⚠️ ORDERED, because an unordered select is not a stable order: Postgres
      // moves a row on every update, so an account with two rows would resolve to
      // a different one from request to request — and the owner's stored answers
      // live on exactly one of them.
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    // Prefer the row that NAMES this pixel (it holds that pixel's stored answers),
    // then the campaign's own ad account. A multi-account owner must never be
    // measured against another account's pixel.
    const list = rows || [];
    const row =
      list.find((r) => r.metadata?.pixel_id === pixelId)
      || list.find((r) => sameAccount(r.ad_account_id, accountId))
      || list[0]
      || null;
    if (!row) return { volumes: null, storedMap: null };
    const volumes = await getPixelVolumes({
      supabase: adminClient,
      integrationId: row.id,
      accessToken,
      pixelId,
      metadata: row.metadata,
    });
    // The answers are looked up across EVERY row by the pixel they name, not read
    // off the row we happened to pick — a duplicate integration row must not hide
    // an answer the owner already gave. See findStoredMap.
    return { volumes, storedMap: findStoredMap(list, pixelId) };
  } catch (err) {
    console.warn("[measurement] pixel read failed:", err.message);
    return { volumes: null, storedMap: null };
  }
}

/** How trustworthy each state leaves the conversion numbers. */
const TRUST = {
  ok: "reliable",
  unmapped: "partial",
  unverified: "unknown",
  no_pixel: "unreliable",
  pixel_silent: "unreliable",
  event_never_fires: "unreliable",
};

/**
 * The verdict, as a pure function of what we read. Exported for tests.
 *
 * ⚠️ ORDER MATTERS AND IT IS NOT SEVERITY ORDER, IT IS CONFIDENCE ORDER. Claiming
 * "this event never fires" while custom events sit unanswered would be guessing:
 * one of those unanswered events may BE the campaign's conversion. Unresolved
 * mapping therefore outranks the scarier finding, because it is the honest one.
 */
export function readMeasurement({ pixelId, eventCode, customEventStr, volumes, storedMap, reportedResults = 0 }) {
  const event = ourEvent(eventCode);
  const label = customEventStr || labelEvent(event);
  const base = { event, event_label: label, pixel_id: pixelId || null, custom_event: customEventStr || null };

  if (!pixelId) {
    return finish({
      ...base,
      state: "no_pixel",
      detail: `This campaign bids for ${label}, but no pixel is attached to its ad sets, so nothing on the site can report back.`,
      fix: "Attach your pixel to the ad set, or rebuild the campaign in Blot with your pixel selected.",
    }, reportedResults, null);
  }
  if (!volumes) {
    return finish({
      ...base,
      state: "unverified",
      detail: `Could not read this pixel's history, so the ${label} count is unconfirmed. Treat it as unchecked, not as broken.`,
      fix: null,
    }, reportedResults, null);
  }

  const events = eventsFromVolumes(volumes);
  const total = events.reduce((sum, e) => sum + (e.count || 0), 0);
  if (!total) {
    return finish({
      ...base,
      state: "pixel_silent",
      detail: `This pixel has recorded nothing at all in the last 28 days, so it is either not installed on the site or not firing.`,
      fix: "Open Events Manager, run Test Events on your site, and confirm the pixel loads on every page.",
      total_events_28d: 0,
    }, reportedResults, 0);
  }

  const mapState = mappingState(storedMap, pixelId, events);
  const byTarget = standardEventVolumes(events, storedMap, pixelId);
  // A custom-event target is matched by NAME on the pixel; a standard one by what
  // the owner said each event means (which counts standard names toward themselves).
  const fires = customEventStr
    ? events.filter((e) => canonicalEvent(e.name) === canonicalEvent(customEventStr)).reduce((s, e) => s + e.count, 0)
    : byTarget[event] || 0;
  const noConversionAnywhere = !Object.keys(byTarget).length;
  const extra = {
    total_events_28d: total,
    fires_28d: fires,
    pixel_records_no_conversion: noConversionAnywhere,
    pixel_events_28d: Object.fromEntries(events.map((e) => [e.name, e.count])),
  };

  if (fires > 0) {
    return finish({ ...base, ...extra, state: "ok", detail: null, fix: null }, reportedResults, fires);
  }
  if (mapState === "unresolved") {
    const pending = unmappedEvents(storedMap, pixelId, events).map((e) => e.name);
    return finish({
      ...base,
      ...extra,
      state: "unmapped",
      unmapped_events: pending,
      detail:
        `Nothing on this pixel is confirmed to mean ${label}, but ${pending.length} of its events `
        + `(${pending.join(", ")}) have never been identified, so one of them might be. Until the owner says, `
        + `the ${label} count cannot be checked.`,
      fix: "Tell Blot in chat what each of those pixel events means, and it will re-read the numbers.",
    }, reportedResults, fires);
  }
  return finish({
    ...base,
    ...extra,
    state: "event_never_fires",
    detail:
      `This campaign bids for ${label}, and the pixel has fired ${label} zero times in 28 days`
      + (noConversionAnywhere
        ? ` — in fact nothing on this pixel marks a completed conversion, every event on it is a click or a view.`
        : `.`)
      + ` Meta is optimising toward something that never happens, so any result it reports here is counting a different event.`,
    fix:
      `In Events Manager, make the site fire ${label} at the moment the conversion actually completes `
      + `(a thank-you or confirmation URL is the simplest rule), then wait for fresh delivery before judging the numbers.`,
  }, reportedResults, fires);
}

/**
 * Stamp the trust level and, where it exists, the contradiction in plain numbers.
 *
 * ⚠️ THE CONTRADICTION IS THE ONE LINE THAT PROVES IT. "Your pixel may be
 * misconfigured" is a sentence people scroll past. "Meta reports 14 Leads; your
 * pixel has fired Lead 0 times" is the same finding with the receipt attached,
 * and it is the difference between the owner acting and not.
 */
function finish(v, reportedResults, fires) {
  const trust = TRUST[v.state];
  const contradiction =
    reportedResults > 0 && fires === 0
      ? `Meta reports ${reportedResults} ${v.event_label} result${reportedResults === 1 ? "" : "s"} for this campaign, and this pixel has fired ${v.event_label} 0 times in the last 28 days. Both cannot be true.`
      : null;
  return { ...v, trust, reported_results: reportedResults, contradiction };
}

/**
 * What the pixel says about the WHOLE SITE, not just this campaign's traffic.
 *
 * ⚠️ THIS IS THE ONLY WAY TO TELL "THE ADS ARE BAD" FROM "THE SITE IS BAD". Every
 * other number on the fact sheet is ad-attributed, so a campaign with a fine CTR
 * and no conversions reads identically whether the creative is mismatched or the
 * checkout is broken — and the recommended move is opposite in each case. The
 * pixel counts every visitor from every source, so it can answer the one question
 * the ad numbers structurally cannot: does this site convert ANYBODY?
 *
 * ⚠️ SITE-WIDE IS NOT AD-ATTRIBUTED, AND THE COMPARISON IS NOT LIKE FOR LIKE.
 * These counts include organic, email, direct, and the owner's own visits, over a
 * rolling 28 days that need not overlap the campaign's dates. It supports one
 * shape of reasoning — "the site converts at X and this campaign's traffic at Y,
 * so the gap is the ads" — and cannot be used to attribute a single conversion.
 */
export function readSiteFunnel({ pixelId, volumes, storedMap, event, campaignLandings = null, campaignResults = null }) {
  if (!volumes) return null;
  const events = eventsFromVolumes(volumes);
  const visitors = events
    .filter((e) => canonicalEvent(e.name) === "PAGEVIEW")
    .reduce((sum, e) => sum + (e.count || 0), 0);
  if (!visitors) return null;
  const byTarget = standardEventVolumes(events, storedMap, pixelId);
  const per100 = (n) => Math.round((n / visitors) * 100 * 100) / 100;
  const conversions = Object.fromEntries(
    Object.entries(byTarget).map(([name, count]) => [name, { count, per_100_visitors: per100(count) }]),
  );
  return {
    visitors_28d: visitors,
    // Every completed conversion the site records, as a rate per 100 visitors.
    // Empty means the site records no completed conversion from ANY source.
    conversions_28d: conversions,
    // The site-wide rate for THIS campaign's event, which is the number to hold
    // against the campaign's own result rate.
    campaign_event_per_100_visitors: event && byTarget[event] != null ? per100(byTarget[event]) : null,
    caveat:
      "Site-wide over 28 days, every traffic source included (organic, direct, email, and the owner's own "
      + "visits), so it is not attributed to this campaign and cannot price a single conversion.",
    ...judgePageEligibility({ visitors, campaignLandings, campaignResults }),
  };
}

/**
 * Can the site-wide rate be used to judge THIS campaign's landing experience?
 *
 * ⚠️ THIS IS A GATE BECAUSE THE CAVEAT WAS PROSE AND PROSE LOSES. The block above has
 * always carried an honest `caveat` saying it is not attributed and not like-for-like. On
 * 2026-08-26 the model read it and wrote anyway: "the page converts 0.3% of everyone who
 * lands... swapping hooks or angles won't move it" — a page verdict, from a denominator
 * that was almost entirely NOT landing-page traffic.
 *
 * The reason is structural, not a reading failure. Blot's own pixel sits in the root
 * layout, so `PageView` fires on every screen of the app — signed-in sessions, /admin,
 * settings, chat. 6,487 pageviews against 62 ad clicks. Most of that denominator is people
 * already using the product, who can never "convert" to a lead. Any SaaS or membership
 * site whose pixel covers the app has the same shape, and the site-wide rate there is
 * "leads per app screen", which says nothing about a landing page.
 *
 * So we compute the campaign's SHARE of the denominator and refuse the comparison when it
 * is a sliver. And we hand back the campaign's OWN landing→result rate, which is properly
 * attributed and is the number a page verdict should rest on.
 */
const COMPARABLE_MIN_SHARE_PCT = 10;

function judgePageEligibility({ visitors, campaignLandings, campaignResults }) {
  const landings = Number.isFinite(campaignLandings) ? campaignLandings : null;
  const results = Number.isFinite(campaignResults) ? campaignResults : null;
  const round2 = (n) => Math.round(n * 100) / 100;

  // The attributed number: of the people this campaign actually delivered to the page,
  // how many converted. Small samples stay reported with their sample size attached
  // rather than suppressed — "1 of 44" is honest and readable; a hidden 1 is not.
  const campaign_page = landings != null && landings > 0 && results != null
    ? {
      landings,
      results,
      results_per_100_landings: round2((results / landings) * 100),
      note:
        "This campaign's OWN landing-page conversion, attributed to its clicks. Judge the page "
        + "on this, not on the site-wide rate. Read it against its sample size: a handful of "
        + "landings cannot establish a rate either way.",
    }
    : null;

  const sharePct = landings != null && visitors > 0 ? round2((landings / visitors) * 100) : null;
  const comparable = sharePct != null && sharePct >= COMPARABLE_MIN_SHARE_PCT;
  return {
    campaign_share_of_visitors_pct: sharePct,
    // The gate the prompt keys off. False means the site-wide rate describes traffic this
    // campaign did not send and cannot be turned into a verdict about its page.
    can_judge_page: comparable,
    page_verdict_basis: comparable ? "site_wide_comparable" : campaign_page ? "campaign_only" : "insufficient",
    ...(comparable
      ? {}
      : {
        not_comparable_reason:
          sharePct == null
            ? "This campaign's landing-page views are unknown, so its share of site traffic cannot be established."
            : `This campaign accounts for about ${sharePct}% of the ${visitors} visitors counted here, so the `
              + "site-wide rate is overwhelmingly other traffic — including, on any site whose pixel covers a "
              + "signed-in product, people already using it who were never going to convert. It cannot be read "
              + "as this campaign's page experience.",
      }),
    ...(campaign_page ? { campaign_page } : {}),
  };
}

/**
 * The measurement fact for one campaign, or null when the question does not apply.
 *
 * Null for anything that promotes no pixel event — an awareness campaign, or a
 * leads campaign using Meta's in-ad form, where the conversion happens on Meta
 * and a pixel is genuinely not part of the loop.
 */
export async function measureCampaign({ adminClient, userId, accessToken, fresh, reportedResults = 0, timeZone = null }) {
  const { eventCode, customEventStr, pixelId } = promotedEvent(fresh);
  // No pixel anywhere on the ad sets. Only a finding when the campaign bids for a
  // pixel event; an in-ad lead form converts on Meta and needs no pixel at all.
  if (!pixelId) {
    return eventCode
      ? readMeasurement({ pixelId: null, eventCode, customEventStr, volumes: null, storedMap: null, reportedResults })
      : null;
  }
  const { volumes, storedMap } = await loadPixelReading({
    adminClient,
    userId,
    accessToken,
    accountId: fresh?.campaignDetail?.accountId || null,
    pixelId,
  });
  // An upper-funnel campaign promotes no conversion event, so there is no event to
  // verify — but its pixel still answers "does this site convert anyone", which is
  // most of what a traffic campaign's owner actually wants to know.
  const base = eventCode
    ? readMeasurement({ pixelId, eventCode, customEventStr, volumes, storedMap, reportedResults })
    : { state: "not_applicable", trust: "unknown", pixel_id: pixelId, event: null, event_label: null };
  // The campaign's own attributed landing→result numbers, so the site-wide block can be
  // gated against them instead of standing in for them. `current` is the window the report
  // reads; lifetime is the fallback when the fetch ran all-time.
  const win = fresh?.current || fresh?.lifetime || null;
  const site = readSiteFunnel({
    pixelId,
    volumes,
    storedMap,
    event: base.event,
    campaignLandings: win?.funnel?.landing_page_views ?? null,
    campaignResults: reportedResults ?? null,
  });
  const daily = await pixelDaily(accessToken, pixelId, base.event, timeZone);
  return { ...base, ...(site ? { site } : {}), ...(daily ? { pixel_daily: daily } : {}) };
}

/**
 * The pixel's own count per day of the campaign's event and of page views, every source. The
 * 28-day totals above cannot show a recording break; a day-by-day count can, and it separates
 * "the site stopped recording" from "the campaign stopped converting". Null when unknown.
 */
async function pixelDaily(accessToken, pixelId, event, timeZone) {
  const days = await getPixelEventDaily(accessToken, pixelId, { days: 14, timeZone });
  if (!days) return null;
  return days.map(({ date, counts }) => ({
    date,
    ...(event ? { [String(event).toLowerCase()]: counts[canonicalEvent(event)] || 0 } : {}),
    page_views: counts.PAGEVIEW || 0,
  }));
}
