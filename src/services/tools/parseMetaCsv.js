/**
 * Turn an Ads Manager export into the numbers Blot reasons about.
 *
 * ⚠️ META'S EXPORT HAS NO FIXED SHAPE, AND THAT IS THE WHOLE PROBLEM THIS FILE
 * EXISTS FOR. The columns are whatever the owner had selected in Ads Manager when
 * they clicked Export, in whatever their interface language is, with the result
 * column renamed after whichever conversion event they optimize for. "Purchases"
 * arrives as "Purchases", "Website purchases", "Purchase (Facebook Pixel)" or
 * "Results" depending on the account. There is no schema to validate against,
 * only a family of resemblances.
 *
 * ⚠️ SO THE MATCHING IS DETERMINISTIC FIRST AND A MODEL ONLY AFTER. Known headers
 * are matched by a normalized alias table, which is fast, free and correct for the
 * common exports. What is left over — and only what is left over — goes to a
 * model that is asked to map unfamiliar column NAMES onto our keys. It never sees
 * the numbers and it never does arithmetic: it answers "which of these columns is
 * spend", and the deterministic code does everything after that.
 *
 * ⚠️ ROWS ARE SUMMED, NOT AVERAGED, EXCEPT WHERE AVERAGING IS THE ONLY HONEST
 * ANSWER. An export split by day or by ad set has to be added back up to describe
 * the campaign — but frequency is a ratio and adding it produces a number like 47.
 * See `AGGREGATION` below; getting this wrong silently invents a campaign that
 * never existed.
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { z } from "zod";

/** Bounded so a pasted account export cannot become an unbounded parse. */
export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 5000;

/**
 * How each field survives having many rows collapsed into one.
 *
 * `sum` for counts and money. `mean` for ratios, weighted by impressions where
 * that is what the ratio is per. Anything absent is simply not aggregated.
 */
const AGGREGATION = {
  spend: "sum",
  impressions: "sum",
  link_clicks: "sum",
  reach: "sum",
  purchases: "sum",
  revenue: "sum",
  leads: "sum",
  landing_page_views: "sum",
  engagements: "sum",
  installs: "sum",
  // ⚠️ NOT A SUM. Frequency is impressions per person; adding a fortnight of
  // daily rows gives 30-something and reads as catastrophic ad fatigue on a
  // campaign nobody has seen twice.
  frequency: "impressions_weighted_mean",
};

/**
 * Header aliases, in ALREADY-NORMALIZED form: lowercased, parenthetical asides
 * dropped, punctuation collapsed to single spaces. An alias written with capitals
 * or brackets can never match, so they are stored the way `norm` leaves them.
 *
 * ⚠️ ORDER WITHIN A KEY IS PREFERENCE ORDER, AND THE LOOKUP HONORS IT BY SCANNING
 * PER KEY RATHER THAN PER COLUMN. "Link clicks" must beat plain clicks: all-clicks
 * counts likes, shares and profile taps, so using it as link clicks inflates the
 * click-through rate and hides a landing page problem behind a healthy CTR.
 *
 * This was originally written column-outer, which quietly defeated the ordering —
 * whichever qualifying column appeared FIRST in the file won, so an export with
 * "Clicks (all)" to the left of "Link clicks" was read with the wrong one. The
 * comment claimed the behavior the code did not have.
 */
const ALIASES = {
  spend: ["amount spent", "amount spent usd", "spend", "total spend", "cost"],
  impressions: ["impressions", "impr"],
  link_clicks: ["link clicks", "unique link clicks", "outbound clicks", "clicks"],
  reach: ["reach", "people reached"],
  frequency: ["frequency"],
  purchases: ["website purchases", "purchases", "purchase", "website purchase", "offline purchases"],
  revenue: [
    "website purchases conversion value",
    "purchases conversion value",
    "purchase conversion value",
    "total conversion value",
    "conversion value",
  ],
  leads: ["website leads", "on facebook leads", "offline leads", "leads", "lead"],
  landing_page_views: ["landing page views", "landing page view"],
  engagements: ["post engagements", "post engagement", "page engagement", "engagements"],
  installs: ["mobile app installs", "app installs", "installs"],
};

/**
 * Columns we recognize in order to IGNORE them.
 *
 * ⚠️ RATIOS AND COSTS ARE NEVER READ FROM AN EXPORT, THEY ARE RECOMPUTED. An
 * exported CPA or ROAS may be rounded, or scoped to a different attribution
 * window than the counts beside it, and a break-even comparison against a number
 * we did not derive ourselves is a verdict resting on somebody else's arithmetic.
 *
 * ⚠️ "Website purchase ROAS" LIVES HERE, NOT UNDER `revenue`. It is a multiple,
 * not an amount. Read as revenue it turns $4,200 of sales into $2.
 */
const IGNORED = [
  "reporting starts", "reporting ends", "day", "date", "delivery", "objective",
  "campaign name", "ad set name", "ad name", "campaign id", "ad set id", "ad id",
  "account name", "account id", "currency", "attribution setting",
  "budget", "budget type", "campaign budget", "ad set budget",
  "results", "result indicator", "result rate",
  "ctr", "cpc", "cpm", "roas", "website purchase roas", "purchase roas",
  "quality ranking", "engagement rate ranking", "conversion rate ranking",
  "amount spent today", "ends", "starts", "bid strategy",
];

/**
 * ⚠️ A PREFIX RULE, BECAUSE THE COST COLUMN IS NAMED AFTER A CUSTOM EVENT. Meta
 * writes "Cost per Add to Cart", "Cost per Complete Registration", "Cost per
 * Schedule" — one per conversion event an account has ever defined, so there is
 * no finite list to enumerate. All of them are costs and all of them are ignored.
 */
const IGNORED_PREFIXES = ["cost per", "coste por", "cout par"];

const norm = (h) =>
  String(h || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const isIgnored = (h) => IGNORED.includes(h) || IGNORED_PREFIXES.some((p) => h.startsWith(p));

/**
 * A CSV reader that understands quotes.
 *
 * ⚠️ SPLITTING ON COMMAS IS WRONG AND WOULD BREAK ON REAL EXPORTS. Campaign names
 * routinely contain commas ("Prospecting | US, CA, UK"), and a naive split shifts
 * every column after it by one — so spend lands in the impressions column and the
 * whole analysis is confidently about numbers that were never there.
 */
export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } // an escaped quote
        else quoted = false;
      } else field += c;
      continue;
    }

    if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }

  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ""));
}

/** "1,240.50" / "$1,240.50" / "1 240,50" -> 1240.5, and "-" / "" -> null. */
function toNumber(raw) {
  const s = String(raw ?? "").trim();
  if (!s || s === "-" || s === "—" || /^n\/?a$/i.test(s)) return null;
  const cleaned = s.replace(/[^0-9.,-]/g, "");
  if (!cleaned) return null;
  // A comma used as a decimal separator: "1240,50". Only when there is exactly
  // one comma, no dot, and two digits after it.
  const decimalComma = /^-?\d+,\d{2}$/.test(cleaned) && !cleaned.includes(".");
  const n = Number(decimalComma ? cleaned.replace(",", ".") : cleaned.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Deterministic pass: which of our keys does each column index carry.
 *
 * ⚠️ THE LOOP IS KEY-OUTER, ALIAS-OUTER, COLUMN-INNER, AND THAT NESTING IS THE
 * WHOLE CORRECTNESS ARGUMENT. For each field we walk its aliases in preference
 * order and take the first COLUMN matching the most-preferred one — so "Link
 * clicks" wins over "Clicks (all)" no matter which of them the export happens to
 * print first. Iterating columns on the outside makes file order the tiebreak,
 * which is not a decision anybody made.
 */
export function mapHeaders(headers) {
  const normalized = headers.map((raw) => ({ index: null, h: norm(raw), raw: String(raw ?? "").trim() }));
  normalized.forEach((entry, index) => { entry.index = index; });

  const mapping = {};
  const claimedColumns = new Set();

  for (const [key, aliases] of Object.entries(ALIASES)) {
    for (const alias of aliases) {
      const hit = normalized.find((c) => c.h === alias && !claimedColumns.has(c.index));
      if (hit) {
        mapping[key] = hit.index;
        claimedColumns.add(hit.index);
        break; // this field is answered; later aliases are less-preferred names for it
      }
    }
  }

  const unmatched = normalized.filter(
    (c) => c.h && !claimedColumns.has(c.index) && !isIgnored(c.h),
  ).map((c) => ({ index: c.index, header: c.raw }));

  return { mapping, unmatched };
}

const MapSchema = z.object({
  columns: z.array(
    z.object({
      header: z.string().describe("The column header, copied exactly as given."),
      field: z
        .enum([
          "spend", "impressions", "link_clicks", "reach", "frequency",
          "purchases", "revenue", "leads", "landing_page_views", "engagements", "installs",
          "none",
        ])
        .describe("Which metric this column holds, or 'none' if it is anything else — an id, a name, a date, a cost, a ratio, or a metric we do not use."),
    }),
  ),
});

/**
 * Ask a model what the leftover columns are.
 *
 * ⚠️ IT SEES HEADERS, NEVER VALUES. The numbers in an export are somebody's
 * business data and there is no reason for them to leave our process. It is also
 * a better prompt: the question is what a column is NAMED, and a page of digits
 * would only invite the model to start doing arithmetic we already do correctly.
 *
 * ⚠️ IT NEVER OVERRIDES A DETERMINISTIC MATCH. Only genuinely unrecognized
 * headers are offered, and a suggestion for a field already claimed is dropped.
 * A model second-guessing "Amount spent (USD)" is a regression, not a rescue.
 */
async function mapUnknownHeaders(unmatched, claimed) {
  if (!unmatched.length) return {};

  const available = Object.keys(AGGREGATION).filter((k) => !claimed.has(k));
  if (!available.length) return {};

  try {
    const { object } = await generateObjectWithFallback("fast", {
      schema: MapSchema,
      unmetered: true,
      maxOutputTokens: 600,
      prompt: [
        "These are column headers from a Meta Ads Manager CSV export. Some are in a language other than English, or are named after a custom conversion event.",
        "",
        "For each one, say which metric it holds. Only these are still unclaimed:",
        available.join(", "),
        "",
        "Anything else — ids, names, dates, costs per something, ratios, rankings, or a metric not on that list — is 'none'.",
        "Do not guess. If a header is ambiguous, answer 'none'.",
        "",
        "Headers:",
        ...unmatched.map((u) => `- ${u.header}`),
      ].join("\n"),
    });

    const out = {};
    for (const col of object?.columns || []) {
      if (!col?.field || col.field === "none") continue;
      if (claimed.has(col.field) || out[col.field] != null) continue;
      const match = unmatched.find((u) => u.header === col.header);
      if (match) out[col.field] = match.index;
    }
    return out;
  } catch (err) {
    console.warn("[parseMetaCsv] header mapping failed:", err.message);
    // A failed mapping pass costs the unusual columns, not the export. The
    // deterministic matches still stand and the form fills whatever is missing.
    return {};
  }
}

/**
 * @param {string} text  the raw CSV
 * @returns {Promise<{ok: true, metrics: object, rows: number, matched: string[], unmatched: string[]} | {ok: false, reason: string}>}
 */
export async function parseMetaCsv(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, reason: "That file was empty." };
  }
  if (text.length > MAX_CSV_BYTES) {
    return { ok: false, reason: "That CSV is too big. Export a single campaign rather than the whole account." };
  }

  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return { ok: false, reason: "I couldn't find any rows in that file. Export it from Ads Manager as a .csv." };
  }
  if (rows.length > MAX_ROWS + 1) {
    return { ok: false, reason: "That export has too many rows. One campaign, summarized or by day, is what this reads." };
  }

  const [headers, ...body] = rows;
  const { mapping, unmatched } = mapHeaders(headers);
  const guessed = await mapUnknownHeaders(unmatched, new Set(Object.keys(mapping)));
  const columns = { ...mapping, ...guessed };

  if (columns.spend == null || columns.impressions == null) {
    return {
      ok: false,
      reason: "I couldn't find spend and impressions in that file. Make sure the export includes them, or fill the numbers in by hand.",
    };
  }

  // ── Collapse the rows. ──
  const sums = {};
  let impressionsTotal = 0;
  let frequencyWeighted = 0;

  for (const row of body) {
    const impressions = columns.impressions != null ? toNumber(row[columns.impressions]) || 0 : 0;
    impressionsTotal += impressions;

    for (const [key, index] of Object.entries(columns)) {
      const value = toNumber(row[index]);
      if (value == null) continue;

      if (AGGREGATION[key] === "sum") sums[key] = (sums[key] || 0) + value;
      else if (AGGREGATION[key] === "impressions_weighted_mean") {
        // Weighted by the row's own impressions: a day with 400 impressions must
        // not pull the average as hard as one with 40,000.
        frequencyWeighted += value * (impressions || 1);
      }
    }
  }

  const metrics = { ...sums };
  if (columns.frequency != null && impressionsTotal > 0) {
    metrics.frequency = Math.round((frequencyWeighted / impressionsTotal) * 100) / 100;
  }

  return {
    ok: true,
    metrics,
    rows: body.length,
    matched: Object.keys(columns),
    // Surfaced so the form can say what it could not read rather than quietly
    // leaving a box blank the owner assumes was filled.
    unmatched: unmatched.filter((u) => !Object.values(guessed).includes(u.index)).map((u) => u.header),
  };
}
