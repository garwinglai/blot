/**
 * The words on each research checklist row: what is starting, then what it found.
 *
 * Specific beats generic. "Opening blot.dev" tells the owner which page, and "Found 3
 * past campaigns worth comparing" tells them something they can check. Pure.
 */
function host(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return url || "your page"; }
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const researchLabels = {
  product: {
    start: (title) => `Reading ${title ? `${title}'s` : "the product's"} price and margin`,
    found: (row) => (!row ? "Couldn't find the product"
      : !(Number(row.margin_percent) > 0) ? `${row.title || "The product"} has no margin on record`
        : `Read ${row.title || "the product"}'s price and ${row.margin_percent}% margin`),
  },
  account: {
    start: () => "Checking your Meta account",
    found: (a) => (a?.integration ? `Using ${a.integration.metadata?.ad_account_name || "your ad account"}`
      : a?.needsChoice ? `Found ${plural((a.accounts || []).length, "ad account")}, need to know which`
        : "No Meta account connected"),
  },
  brand: {
    start: () => "Reading your brand kit",
    found: (s) => (s.missing.length ? "Read your brand kit, some of it is empty" : "Read your business, buyer and voice"),
  },
  page: {
    start: (url) => `Opening ${host(url)}`,
    found: (url, res) => {
      const n = res?.audit?.findings?.length || 0;
      return res?.audit?.status === "ok" ? `Read ${host(url)}${n ? `, ${plural(n, "thing")} worth fixing` : ""}` : `Couldn't open ${host(url)}`;
    },
    missed: (url) => `Couldn't open ${host(url)}`,
  },
  pixel: {
    start: () => "Reading what your pixel recorded",
    found: (p) => (p?.choice?.state === "choose" ? "Found more than one pixel"
      : p?.choice?.state === "none" ? "No pixel assigned to this account"
        : p?.volumes ? "Read 28 days of pixel events" : "Couldn't read the pixel"),
  },
  past: {
    start: (accountName) => `Pulling past campaigns from ${accountName || "your ad account"}`,
    found: (past) => (!past?.count ? "No past campaigns on this account"
      : `Found ${plural(past.count, "past ad set")}, ${past.used_count} worth comparing`),
  },
  creatives: {
    start: () => "Looking at the creatives you shared",
    found: (n) => `Looked at ${plural(n, "creative")}`,
  },
  benchmarks: {
    start: (noun) => `Looking up benchmark reports on what a ${noun} costs`,
    // Publishers by name, so the owner can see what the estimate rests on before the strategy cites it.
    found: ({ noun, basis, publishers = [] }) => (basis === "searched" && publishers.length
      ? `Found ${plural(publishers.length, "benchmark report")} on what a ${noun} costs: ${publishers.join(", ")}`
      : basis === "recalled" ? `No benchmark report backed what a ${noun} costs, so it's estimated from memory`
        : `Couldn't find what a ${noun} costs`),
  },
  economics: {
    start: (nouns, budgetDisplay) => `Working out what a ${nouns.join(" and a ")} can cost${budgetDisplay ? ` at ${budgetDisplay} a day` : ""}`,
    found: (section) => {
      const costed = (section?.options || []).filter((o) => o.projected_cost_display);
      return costed.length ? `Priced ${costed.map((o) => `a ${o.result_noun} at about ${o.projected_cost_display}`).join(" and ")}` : "Couldn't price this yet";
    },
  },
};
