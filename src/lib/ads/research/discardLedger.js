/**
 * Who the search found and did not show, and why.
 *
 * ⚠️ THIS EXISTS BECAUSE A LIVE RUN KEPT 1 OF 71 ADVERTISERS AND LEFT NO RECORD
 * OF THE OTHER 70. `competitor_research_brands.discard_reason` had been on the
 * table since the schema was normalized and had never once been written — 34
 * brand rows, all `kept`. So the only way to see the funnel was to read terminal
 * logs from a run that had already finished, which means the single most
 * important question about this feature ("what is it throwing away?") could not
 * be asked of the data at all.
 *
 * ⚠️ A LEDGER, NOT A FILTER. Nothing here changes which advertisers are shown.
 * It records decisions the engine has already made, so that a bad shortlist can
 * be diagnosed after the fact instead of reproduced.
 *
 * ⚠️ NO ADS ARE STORED FOR A DISCARD. What is wanted from a rejected advertiser
 * is its name, how many ads it ran, which term surfaced it and why it went —
 * four fields. Keeping its creative would multiply the write by twenty for
 * rows nothing renders.
 */

/**
 * Why an advertiser did not make the report.
 *
 * ⚠️ THESE ARE THE STAGES THE ENGINE ACTUALLY HAS, and the original seven values
 * on the column were not. That vocabulary (`marketplace`, `single_ad`,
 * `foreign`, `off_topic`, `advertorial`, `recruitment`, `self`) was written from
 * what we imagined the gates would find, before the gates existed; the real
 * pipeline drops advertisers at six places and only one of them (off_topic) has
 * a motive that vocabulary can name.
 * The vision and read gates DO return a reason in principle — the model is asked
 * for a reject list, not an explanation — so `vision_reject` and `read_reject`
 * record which judge said no, which is the honest granularity.
 */
export const DISCARD_REASONS = Object.freeze({
  /** Ads point at a shortener, quiz host or link-in-bio rather than a business. */
  FUNNEL: "funnel",
  /**
   * The shortlist was longer than the pick is shown, so the model never saw
   * them.
   *
   * ⚠️ THIS IS A DIFFERENT FACT FROM not_picked AND CONFLATING THEM WOULD HIDE
   * THE ONE THING WORTH KNOWING. "The model rejected 11" is a judgment problem;
   * "the model was never shown 59" is a truncation problem, and only the second
   * is fixed by raising a slice width.
   */
  NOT_OFFERED: "not_offered",
  /** Real advertiser, shown to the pick, not chosen. Silence is a rejection. */
  NOT_PICKED: "not_picked",
  /**
   * Their ads do not mention what we searched for.
   *
   * ⚠️ NOTHING WRITES THIS ANY MORE, DELIBERATELY. It was written by a keyword
   * veto that ran after the pick and deleted the one genuine rival in a live set
   * for writing conversational copy — see onTopicCount. The count now reaches
   * the read gate as a fact and a rejection there is recorded as `read_reject`,
   * which is the honest label: a model decided, not a word-match. The value
   * stays in the vocabulary because the database constraint allows it and a
   * future gate that can actually judge topic may want it.
   */
  OFF_TOPIC: "off_topic",
  /** The creative-vision gate said these ads are not selling the thing. */
  VISION: "vision_reject",
  /** The copy-read gate said this advertiser is not a peer. */
  READ: "read_reject",
});

const ALL = new Set(Object.values(DISCARD_REASONS));

/**
 * ⚠️ BOUNDED, BECAUSE A FARMED KEYWORD RETURNS HUNDREDS. A pool of affiliates on
 * a poisoned term would otherwise write a row per affiliate on every run. The
 * cap is generous enough that a normal run (71 candidates was the measured
 * worst) is recorded whole.
 */
export const MAX_DISCARDS = 100;

/** Same name, any casing or padding, is the same advertiser. */
const key = (name) => String(name || "").trim().toLowerCase();

/**
 * Collects discards as the engine makes them.
 *
 * ⚠️ FIRST REASON WINS. An advertiser dropped as a funnel is not then also
 * "not picked" — it never reached the pick. Recording the later stage would
 * report the funnel filter as doing nothing.
 */
export function discardLedger() {
  const seen = new Map();

  return {
    /**
     * @param {Object} brand — a candidate carrying page_name and optionally
     *   page_id, ad_count and ads with `_term`
     * @param {string} reason — one of DISCARD_REASONS
     */
    drop(brand, reason) {
      const name = String(brand?.page_name || "").trim();
      if (!name || !ALL.has(reason) || seen.size >= MAX_DISCARDS) return;
      if (seen.has(key(name))) return;
      seen.set(key(name), {
        page_id: brand.page_id ? String(brand.page_id) : null,
        page_name: name,
        link_domain: brand.link_domain ? String(brand.link_domain).toLowerCase() : null,
        ad_count: Number.isInteger(brand.ad_count) ? brand.ad_count : (brand.ads?.length || 0),
        found_by_term: (brand.ads || []).map((a) => a?._term).find(Boolean)
          || brand.found_by_term || null,
        discard_reason: reason,
      });
    },

    /** Every advertiser in `list` that is not in `keptNames`, at one reason. */
    dropAllExcept(list, keptNames, reason) {
      const keep = new Set([...(keptNames || [])].map(key));
      for (const b of list || []) if (!keep.has(key(b?.page_name))) this.drop(b, reason);
    },

    get size() { return seen.size; },

    /** Rows ready to store, in the order they were dropped. */
    rows() { return [...seen.values()]; },

    /** One line for the log, so a bad run is diagnosable before the next query. */
    summary() {
      const counts = {};
      for (const d of seen.values()) counts[d.discard_reason] = (counts[d.discard_reason] || 0) + 1;
      return Object.entries(counts).map(([r, n]) => `${n} ${r}`).join(", ") || "none";
    },
  };
}
