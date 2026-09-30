/**
 * What is missing, split into the kinds that need different replies.
 *
 * A GAP changes the strategy and the owner can fix it in a minute: a panel button, a
 * one-line answer in chat, or a picker. A BLIND SPOT is something they cannot fix now
 * (no campaign history, a page that would not load). Blind spots are stated in the
 * strategy and never asked. Pure.
 *
 * ⚠️ ONLY THE BLOCKING GAPS ARE ASKED (see BLOCKING_GAP_IDS). Owner call 2026-09-18:
 * asking for a campaign should produce a draft, not a questionnaire. Everything else
 * research finds is carried into the handoff Blot writes once the draft exists, where
 * it reads as "here is what I assumed and what to fix" rather than as another form.
 */
/** `field` names what is added there, so several fixes on one panel can share one button ("Add product price and website link"). */
const panel = (href, label, field = null) => ({ kind: "panel", href, label, ...(field && { field }) });
const ask = () => ({ kind: "ask" });
const picker = (type) => ({ kind: "picker", picker: type });

function host(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return "their site"; }
}

/**
 * Why the website link matters, by Meta's rule for the campaign this is likely to be: sales,
 * traffic and website leads can't launch without it, and awareness or engagement run on the
 * ad itself. Nothing else is read in its place. Where a lead campaign's leads go is derived
 * from whether this link exists at all (settleLeadDestination).
 */
function productUrl(s, intake) {
  const fix = panel(productHref(s.product), "Add product website link", "website link");
  const read = "and you read the page to see the funnel people land in and write ads that match what it says";
  const objective = intake?.objective;
  if (objective === "AWARENESS" || objective === "ENGAGEMENT") {
    return { label: "Product website link", why: `optional for this campaign, since Meta runs it on the ad itself. With one the ads can send people to the website, ${read}`, fix };
  }
  if (intake?.lead_destination === "WEBSITE") {
    return { label: "Product website link", why: `they chose to send leads to their website, so Meta won't launch the campaign without its link, ${read}`, fix };
  }
  if (s.economics?.leads_likely || objective === "LEADS") {
    return { label: "Product website link", why: `it's where people who tap the ads can sign up, ${read}`, fix };
  }
  const kind = objective === "TRAFFIC" ? "traffic" : "sales";
  return { label: "Product website link", why: `a ${kind} campaign sends people to this website, so Meta won't launch one without its link, ${read}`, fix };
}

function productHref(product) {
  const q = product?.title ? `?searchQuery=${encodeURIComponent(product.title)}` : "";
  return `/panel/products${q}`;
}

const GAP_RULES = {
  // ⚠️ THE FOUR PRODUCT DETAILS ALL POINT AT THE PRODUCT PANEL, because that is where all
  // four are edited (ProductRow: price, margin_percent, product_type, product_url). Two of
  // them were `ask()`, which is how a product step with only the margin missing rendered
  // NO button at all — and the "tell me when you're done" line is gated on that button, so
  // the owner was asked for a number with nowhere to put it and no way to say they had.
  // Live 2026-09-19. Typing it in chat still works and still saves: productPatch keys off
  // the gap id, never the fix kind.
  price: (s) => ({ label: "Product price", why: "you price the campaign off it: break-even, what a sale or signup can cost, and how far the daily budget goes at that cost", fix: panel(productHref(s.product), "Add product price", "price") }),
  margin: (s) => ({ label: "Profit margin", why: "you work out what's left on a sale from it, which sets the most a customer can cost before the campaign loses money", fix: panel(productHref(s.product), "Add product profit margin", "profit margin") }),
  product_url: productUrl,
  product_type: (s) => ({ label: "What kind of product this is", why: "you pick the campaign type and how the ads sell from it", fix: panel(productHref(s.product), "Add what kind of product this is", "type") }),
  customer_lifetime: () => ({ label: "How long a subscriber stays", why: "a subscriber keeps paying, so pricing one on a single payment makes a campaign that pays off look like a loss. Roughly how many months they stay, or what one is worth in total, both work", fix: ask() }),
  business_description: () => ({ label: "What the business does", why: "the strategy has nothing to position against", fix: panel("/panel/brandkit?tab=business", "Describe your business") }),
  buyer: () => ({ label: "Who buys", why: "every angle is written for a specific buyer", fix: panel("/panel/brandkit?tab=business", "Describe your buyer") }),
  voice: () => ({ label: "Brand voice", why: "hooks and copy should sound like them", fix: panel("/panel/brandkit?tab=voice", "Add your voice") }),
  meta_connection: () => ({ label: "Meta ad account", why: "past campaigns and pixel data are how the plan uses their real costs instead of benchmarks", fix: panel("/panel/integrations", "Connect Meta") }),
  ad_account_choice: () => ({ label: "Which ad account", why: "reading the wrong account would plan off another business's numbers", fix: picker("ad_account_selection") }),
  pixel_choice: () => ({ label: "Which pixel", why: "it decides what conversions the plan can count on", fix: panel("/panel/integrations", "Choose your pixel") }),
  pixel_mapping: () => ({ label: "What your pixel's events mean", why: "events nobody has named count toward nothing, so the plan would run on benchmarks instead of their own results", fix: picker("pixel_event_map") }),
  lead_value: () => ({ label: "How many leads become paying customers", why: "a lead or signup isn't a sale, so without that rate (or what a lead is worth) cost per lead can't be judged against what a customer earns", fix: ask() }),
  past_campaign_choice: () => ({ label: "Which past campaign to compare against", why: "the comparison sets the cost the plan is measured from", fix: picker("campaign_selection") }),
};

/** The product's own details, asked in their own step before research runs (productCheck). */
export const PRODUCT_GAP_IDS = Object.freeze(["price", "margin", "product_type", "product_url"]);

/**
 * The gaps Blot stops to ask about, and the whole of them. Two reasons earn a place,
 * and "would improve the plan" is neither — that test lets every gap back in, which is
 * the questionnaire this exists to avoid. Asking still never blocks: the message always
 * carries "Continue without these", and going ahead builds on benchmarks instead.
 *
 * NOTHING REAL TO PLAN FROM:
 *   meta_connection    no account, so there is nothing to build into and nothing real
 *                      to read. Every number would be a category average.
 *   ad_account_choice  several accounts and no way to guess. Reading the wrong one
 *                      prices this campaign off another business's results.
 *   pixel_mapping      a HARD gate on the build itself: pixelMappingGate refuses the
 *                      plan emit for SALES and LEADS while the pixel is firing events
 *                      nobody has identified. Not asking here means the build dies
 *                      mid-way with nothing to show for the wait.
 *
 * ⚠️ ONLY THE OWNER KNOWS IT, AND THE WHOLE PLAN IS PRICED ON IT (owner call 2026-09-18,
 * after these were briefly demoted to the handoff):
 *   customer_lifetime  a subscriber keeps paying, so pricing one on a single payment
 *                      makes a campaign that pays off look like a loss.
 *   lead_value         a lead is not a sale. Without the close rate or what a lead is
 *                      worth, cost per lead has nothing to be judged against.
 *
 * ⚠️ WHICH OF THE TWO GETS ASKED IS ALREADY DECIDED BY THE BUSINESS, not by this list.
 * customer_lifetime is raised by buildProductSection only for a subscription;
 * lead_value by buildEconomicsSection only when leads are the likely result. A
 * one-off physical product is asked neither, correctly — price and margin are the
 * whole of its economics. Adding a question here means adding the rule that raises it.
 *
 * Everything else — brand voice, which pixel, which past campaign — goes to the handoff.
 */
export const ASKED_GAP_IDS = Object.freeze([
  "meta_connection", "ad_account_choice", "pixel_mapping", "customer_lifetime", "lead_value",
]);

/** The gaps to put to the owner now, and the ones the handoff reports instead. Pure. */
export function splitAskedGaps(gaps) {
  const all = gaps || [];
  return {
    asked: all.filter((g) => ASKED_GAP_IDS.includes(g.id)),
    reported: all.filter((g) => !ASKED_GAP_IDS.includes(g.id)),
  };
}

export function deriveGaps(sections, { intake = null } = {}) {
  const s = sections || {};
  const missing = [
    ...(s.product?.missing || []),
    ...(s.brand?.missing || []),
    ...(s.account?.missing || []),
  ];
  if (s.economics?.needs_lead_value) missing.push("lead_value");
  // Leads going to an Instant Form need no website link.
  const gaps = [...new Set(missing)]
    .filter((id) => !(intake?.lead_destination === "INSTANT_FORM" && id === "product_url"))
    .filter((id) => GAP_RULES[id])
    .map((id) => ({ id, ...GAP_RULES[id](s, intake) }));

  const blindTo = [];
  if (s.page && !s.page.read && s.page.reason !== "no_url") blindTo.push("landing_page_unreadable");
  if (s.account?.meta?.connected && s.account?.past?.count === 0) blindTo.push("no_campaign_history");
  if (s.account?.meta?.connected && !s.account?.past) blindTo.push("past_campaigns_unreadable");
  if (s.account?.pixel?.state === "none_assigned") blindTo.push("no_pixel_assigned");
  if (s.account?.pixel?.state === "unreadable") blindTo.push("pixel_unreadable");
  if (s.account?.pixel?.records_nothing) blindTo.push("pixel_records_no_conversions");

  return { gaps, blindTo };
}
