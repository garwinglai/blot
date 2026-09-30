/**
 * The count check, assembled in code: what they shared does not match what the budget reads.
 *
 * Owner call 2026-09-29. It opens on what they provided, each with how it will be used, which is
 * also where anything pulled from earlier in the chat is said back. Fewer than the budget reads:
 * keep what they have, or Blot makes the rest (or they share more). More: they name one to drop,
 * or keep them all. Either answer builds at once. Pure. "" when there is nothing to ask.
 */
import { formatMoney } from "@/lib/utils/money";
import { creativePlan } from "../ownAds/creativePlan";
import { ownAdsShared } from "../ownAds/ownAdConcepts";
import { KEEP_CURRENT_TEXT, FILL_REST_TEXT, KEEP_AS_IS_TEXT } from "../ownAds/ownAdsRecord";
import { sayTab } from "./stepWayOut";
import { fence, join, clean } from "./docFormat";

const ads = (n) => `${n} ad${n === 1 ? "" : "s"}`;

const USE = {
  own_ad: "Run as it is",
  remake_for_product: "Copy its layout for your product",
  inspiration: "Borrow its idea",
  describe: "Made to your description",
};

/**
 * What they provided, each with how it will be used, as the chat's matchup rows. Owner call
 * 2026-09-29: this is where Blot says back what it pulled from earlier in the chat, so a
 * misread is caught here, before the build, and never has to be repeated by the owner.
 */
export function providedBlock(items) {
  const rows = (items || []).map((i, n) => ({
    id: i.key || `p${n}`,
    hook: clean(i.source === "describe" ? i.description : i.name ? `#${i.name}` : i.shows || "Your ad"),
    use: i.source === "reference" ? USE[i.use] || USE.inspiration : USE[i.source],
    note: i.source === "own_ad" && i.shows ? clean(i.shows) : null,
    thumb: i.url || null,
    name: i.name ? clean(i.name) : null,
  }));
  return rows.length ? fence("matchup", { items: rows }) : "";
}

export function renderAdCountDocument({ ownAds, research }) {
  const plan = creativePlan({ ownAds, research });
  if (!plan?.open) return "";
  const provided = ownAdsShared(ownAds, research);
  const budget = research?.intake?.daily_budget_cents;
  const perDay = budget > 0 ? ` at ${formatMoney(budget, research?.intake?.currency || "USD")} a day` : "";
  // Pulled from earlier in the chat: say so, so they know nothing needs repeating.
  const intro = ownAds?.from_earlier
    ? `From what you've shared so far, I have ${ads(plan.own)} ready for this campaign:`
    : `Here's what you shared, and how I'll use each one:`;

  if (plan.gap === "under") {
    const missing = plan.target - plan.own;
    return join(
      intro,
      providedBlock(provided),
      `Your budget${perDay} can test **${ads(plan.target)}**. Want to add ${missing === 1 ? "another" : missing}? Share ${missing === 1 ? "one" : "them"} here, or I'll make ${missing === 1 ? "it" : "them"}.`,
      "Or keep what you have. Fewer ads means each one gets more of the budget, but there's less to compare.",
      [sayTab(KEEP_CURRENT_TEXT), sayTab(FILL_REST_TEXT)].join("\n"),
    );
  }
  return join(
    intro,
    providedBlock(provided),
    `Your budget${perDay} reads about **${ads(plan.target)}** cleanly. More than that splits the spend thinner, so each ad takes longer to show whether it's working.`,
    "Want to drop one? Tell me which, or keep them all.",
    sayTab(KEEP_AS_IS_TEXT),
  );
}
