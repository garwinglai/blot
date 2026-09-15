import { DESTINATION_REPLIES } from "./researchRecord";

/**
 * What is missing, split into the two kinds that need different replies.
 *
 * A GAP changes the strategy and the owner can fix it in a minute: a panel button, a
 * one-line answer in chat, or a picker. A BLIND SPOT is something they cannot fix now
 * (no campaign history, a page that would not load). Gaps are asked once, together.
 * Blind spots are stated in the strategy and never asked. Pure.
 */
/** `field` names what is added there, so several fixes on one panel can share one button ("Add product price and website link"). */
const panel = (href, label, field = null) => ({ kind: "panel", href, label, ...(field && { field }) });
const ask = () => ({ kind: "ask" });
const picker = (type) => ({ kind: "picker", picker: type });
const choice = (options) => ({ kind: "choice", options });

function host(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return "their site"; }
}

/** Both places a lead can land, each with what it gives and costs for this business. */
function leadDestination(s) {
  const site = host(s.page?.url);
  const leads = s.account?.pixel?.leads_28d;
  const onSite = leads > 0
    ? `${site} keeps the signup where it happens, and Meta can optimize on the ${leads} leads their pixel recorded in the last 28 days`
    : `${site} keeps the signup where it happens, but Meta needs a lead event it can see there${s.account?.pixel ? ", and none fired in the last 28 days" : ""}`;
  return {
    label: "Where leads go",
    why: `${onSite}. A form inside Facebook or Instagram usually brings more leads for less, but those people never see ${site} and arrive as contact details to follow up. Their call, and the strategy is built on it`,
    fix: choice([
      { label: DESTINATION_REPLIES.WEBSITE, text: DESTINATION_REPLIES.WEBSITE },
      { label: "Use an Instant Form", text: DESTINATION_REPLIES.INSTANT_FORM },
    ]),
  };
}

/** A lead campaign with no website link: whether they have a website for signups, or leads go to an Instant Form. */
function leadPage(s) {
  return {
    label: "A website for leads",
    why: "the product has no website link. If they have a website where people sign up, adding its link sends leads there and Blot reads the page for the strategy. If not, leads go to an Instant Form: a short form that opens inside Facebook or Instagram with their name and email already filled in, so it usually brings more leads for less, and they arrive as contact details to follow up rather than visits to the site. Their call, and the strategy is built on it",
    fix: choice([
      { ...panel(productHref(s.product), "Add product website link", "website link") },
      { label: "Use an Instant Form", text: DESTINATION_REPLIES.INSTANT_FORM },
    ]),
  };
}

/**
 * Why the page link matters, by Meta's rule for the campaign this is likely to be: sales,
 * traffic and website leads can't launch without it, and awareness or engagement run on the
 * ad itself. Nothing else is read in its place. (A lead campaign that hasn't chosen where
 * leads go is asked leadPage instead.)
 */
function productUrl(s, intake) {
  const fix = panel(productHref(s.product), "Add product website link", "website link");
  const read = "and no page is read for the strategy until it's on the product";
  const objective = intake?.objective;
  if (objective === "AWARENESS" || objective === "ENGAGEMENT") {
    return { label: "Product website link", why: `optional for this campaign, since Meta runs it on the ad itself. With one the ads can send people to the website, ${read}`, fix };
  }
  if (intake?.lead_destination === "WEBSITE") {
    return { label: "Product website link", why: `they chose to send leads to their website, so Meta won't launch the campaign without its link, ${read}`, fix };
  }
  const kind = objective === "TRAFFIC" ? "traffic" : "sales";
  return { label: "Product website link", why: `a ${kind} campaign sends people to this website, so Meta won't launch one without its link, ${read}`, fix };
}

function productHref(product) {
  const q = product?.title ? `?searchQuery=${encodeURIComponent(product.title)}` : "";
  return `/panel/products${q}`;
}

const GAP_RULES = {
  price: (s) => ({ label: "Product price", why: "break-even and every cost target are computed from it", fix: panel(productHref(s.product), "Add product price", "price") }),
  margin: () => ({ label: "Profit margin", why: "without it there is no break-even, so no way to say what a sale can cost", fix: ask() }),
  product_url: productUrl,
  product_type: () => ({ label: "What kind of product this is", why: "it decides which campaign type fits how they sell", fix: ask() }),
  customer_lifetime: () => ({ label: "How long a subscriber stays", why: "a subscriber keeps paying, so pricing one on a single payment makes a campaign that pays off look like a loss. Roughly how many months they stay, or what one is worth in total, both work", fix: ask() }),
  business_description: () => ({ label: "What the business does", why: "the strategy has nothing to position against", fix: panel("/panel/brandkit?tab=business", "Describe your business") }),
  buyer: () => ({ label: "Who buys", why: "every angle is written for a specific buyer", fix: panel("/panel/brandkit?tab=avatar", "Describe your buyer") }),
  voice: () => ({ label: "Brand voice", why: "hooks and copy should sound like them", fix: panel("/panel/brandkit?tab=voice", "Add your voice") }),
  meta_connection: () => ({ label: "Meta ad account", why: "past campaigns and pixel data are how the plan uses their real costs instead of benchmarks", fix: panel("/panel/integrations", "Connect Meta") }),
  ad_account_choice: () => ({ label: "Which ad account", why: "reading the wrong account would plan off another business's numbers", fix: picker("ad_account_selection") }),
  pixel_choice: () => ({ label: "Which pixel", why: "it decides what conversions the plan can count on", fix: panel("/panel/integrations", "Choose your pixel") }),
  pixel_mapping: () => ({ label: "What your pixel's events mean", why: "events nobody has named count toward nothing, so the plan would run on benchmarks instead of their own results", fix: picker("pixel_event_map") }),
  lead_value: () => ({ label: "How many leads become paying customers", why: "a lead or signup isn't a sale, so without that rate (or what a lead is worth) cost per lead can't be judged against what a customer earns", fix: ask() }),
  past_campaign_choice: () => ({ label: "Which past campaign to compare against", why: "the comparison sets the cost the plan is measured from", fix: picker("campaign_selection") }),
  lead_destination: leadDestination,
  lead_page: leadPage,
};

/** The product's own details, asked in their own step before research runs (productCheck). */
export const PRODUCT_GAP_IDS = Object.freeze(["price", "margin", "product_type", "product_url", "lead_page"]);

export function deriveGaps(sections, { intake = null } = {}) {
  const s = sections || {};
  const missing = [
    ...(s.product?.missing || []),
    ...(s.brand?.missing || []),
    ...(s.account?.missing || []),
  ];
  if (s.economics?.needs_lead_value) missing.push("lead_value");
  // Where leads go is the owner's call once a lead campaign is likely: a site or a form when
  // there is a page, and whether they have one when there isn't. Either question covers the
  // page link, and a form needs none.
  const leads = s.economics?.leads_likely || intake?.objective === "LEADS";
  const chosen = intake?.lead_destination;
  if (leads && !chosen) missing.push(s.page?.url ? "lead_destination" : "lead_page");
  const linkCovered = leads && (chosen === "INSTANT_FORM" || (!chosen && !s.page?.url));
  const gaps = [...new Set(missing)]
    .filter((id) => !(linkCovered && id === "product_url"))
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
