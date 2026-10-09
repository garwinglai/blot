/**
 * Plant a problem in a REAL campaign's history by rewriting Meta's insights answers before
 * the analyzer sees them. Nothing in src/ changes and nothing on Meta is touched: every
 * insights read goes through global fetch to a `/insights` endpoint, so this is the one seam.
 *
 *   dormant:  the campaign stops delivering from `from`. Every time range is cut off the day
 *             before, so Meta reports no delivery from then on, which is exactly how a stalled
 *             campaign reads. Statuses stay today's (active), so it reads "live, not spending".
 *   tracking: purchases stop being recorded from `from`; spend, clicks and page views go on.
 *             Daily rows on or after `from` lose their purchases. A range row loses the
 *             purchases Meta reports for the same query restarted at `from`, matched per row
 *             (ad, ad set, age, placement...), and its cost per purchase and ROAS are redone.
 *             The pixel's own /stats buckets lose their purchases from \`from\` too, the way a
 *             real recording break looks (the site stops sending the event).
 *
 * Replay reads always use fixed time ranges (fetchFreshData `at`), never presets.
 */

const PURCHASE = /purchase/i;
const COUNT_FIELDS = ["actions", "action_values", "conversions", "conversion_values"];
const DIMENSIONS = ["account_id", "campaign_id", "adset_id", "ad_id", "age", "gender", "country", "region",
  "publisher_platform", "platform_position", "device_platform", "impression_device", "body_asset", "title_asset"];

const dayBefore = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const keyOf = (row) => DIMENSIONS.map((d) => (typeof row[d] === "object" ? row[d]?.id : row[d]) ?? "").join("|");
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

/** Subtract `tail`'s purchase entries from `row`'s, every attribution key, then redo the ratios. */
function subtractPurchases(row, tail) {
  for (const f of COUNT_FIELDS) {
    if (!Array.isArray(row[f])) continue;
    row[f] = row[f].map((e) => {
      if (!PURCHASE.test(e.action_type)) return e;
      const t = tail?.[f]?.find((x) => x.action_type === e.action_type);
      const out = { ...e };
      for (const k of Object.keys(out)) {
        if (k !== "action_type" && t && t[k] != null) out[k] = String(Math.max(0, Number(out[k]) - Number(t[k])));
      }
      return out;
    }).filter((e) => !PURCHASE.test(e.action_type) || Number(e.value) > 0);
  }
  const spend = Number(row.spend) || 0;
  const count = (type) => Number(row.actions?.find((a) => a.action_type === type)?.value) || 0;
  const value = (type) => Number(row.action_values?.find((a) => a.action_type === type)?.value) || 0;
  for (const f of ["cost_per_action_type", "cost_per_conversion"]) {
    if (!Array.isArray(row[f])) continue;
    row[f] = row[f].flatMap((e) => {
      if (!PURCHASE.test(e.action_type)) return [e];
      const n = count(e.action_type);
      return n > 0 ? [{ action_type: e.action_type, value: (spend / n).toFixed(6) }] : [];
    });
  }
  for (const f of ["purchase_roas", "website_purchase_roas"]) {
    if (!Array.isArray(row[f])) continue;
    row[f] = row[f].flatMap((e) => {
      const v = value(e.action_type);
      return v > 0 && spend > 0 ? [{ action_type: e.action_type, value: (v / spend).toFixed(6) }] : [];
    });
  }
  return row;
}

async function allPages(realFetch, url) {
  const rows = [];
  let next = url;
  while (next) {
    const body = await (await realFetch(next)).json();
    if (body.error) throw new Error(`plant tail read failed: ${body.error.message}`);
    rows.push(...(body.data || []));
    next = body.paging?.next || null;
  }
  return rows;
}

export function installPlant({ kind, from }) {
  if (!["dormant", "tracking"].includes(kind) || !/^\d{4}-\d{2}-\d{2}$/.test(from || "")) {
    throw new Error(`--plant must be dormant:YYYY-MM-DD or tracking:YYYY-MM-DD`);
  }
  const realFetch = globalThis.fetch;
  const stats = { rewritten: 0, untouched: 0 };

  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (kind === "tracking" && url.hostname.endsWith("facebook.com") && url.pathname.endsWith("/stats")) {
      const body = await (await realFetch(input, init)).json();
      for (const row of body.data || []) {
        if (!Array.isArray(row.data) || !row.start_time) continue;
        const day = new Date(row.start_time).toISOString().slice(0, 10);
        if (day >= from) row.data = row.data.filter((e) => !PURCHASE.test(e.value || ""));
      }
      stats.rewritten++;
      return json(body);
    }
    const isInsights = url.hostname.endsWith("facebook.com") && url.pathname.endsWith("/insights") && (init?.method || "GET") === "GET";
    const range = isInsights && url.searchParams.get("time_range") ? JSON.parse(url.searchParams.get("time_range")) : null;
    if (!range || range.until < from) { if (isInsights) stats.untouched++; return realFetch(input, init); }
    stats.rewritten++;

    if (kind === "dormant") {
      if (range.since >= from) return json({ data: [] });
      url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: dayBefore(from) }));
      return realFetch(url.toString(), init);
    }

    const body = await (await realFetch(input, init)).json();
    if (body.error || !Array.isArray(body.data)) return json(body);
    if (url.searchParams.get("time_increment") === "1") {
      body.data = body.data.map((r) => (r.date_start >= from ? subtractPurchases(r, r) : r));
      return json(body);
    }
    if (range.since >= from) { body.data = body.data.map((r) => subtractPurchases(r, r)); return json(body); }
    const tailUrl = new URL(url);
    tailUrl.searchParams.set("time_range", JSON.stringify({ since: from, until: range.until }));
    for (const p of ["after", "before"]) tailUrl.searchParams.delete(p);
    const tail = new Map((await allPages(realFetch, tailUrl.toString())).map((r) => [keyOf(r), r]));
    body.data = body.data.map((r) => subtractPurchases(r, tail.get(keyOf(r))));
    return json(body);
  };
  return stats;
}

export const __test__ = { subtractPurchases, keyOf, dayBefore };
