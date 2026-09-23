/**
 * [STRATEGY]: the version on record, its math and its tradeoffs.
 *
 * The strategy lives on the conversation, so every later turn discusses and builds the
 * saved version rather than Blot's memory of what it wrote. Ads are listed with their
 * position so the creatives step and the owner mean the same ad by "ad 2". Pure.
 */
import { factLines, withMoney } from "./factLines";
import { currentStrategy } from "../strategy/strategyRecord";

function adLines(ads = []) {
  return ads.map((ad, i) => {
    const creative = ad.creative_source === "owner_asset" ? `their finished ad (asset ${ad.asset_id})`
      : ad.creative_source === "owner_reference" ? `made from their ${ad.asset_id ? `image (asset ${ad.asset_id})` : "Research reference"}`
        : "generated";
    return [
      `- Ad ${i + 1} (ad_index ${i})${ad.from_owner ? ", the owner's own idea" : ""}: ${ad.angle}. Creative: ${creative}.`,
      `  hook: ${ad.hook}`,
      `  primary text: ${ad.primary_text}`,
      `  headline: ${ad.headline}`,
      `  buyer reason: ${ad.buyer_reason} (${ad.angle_strategy}, ${ad.awareness})`,
    ].join("\n");
  });
}

export function renderStrategyBlock(record, { currency = "USD" } = {}) {
  const version = currentStrategy(record);
  if (!version) return "";
  const { ads, findings, change_summary: change, ...rest } = version.strategy;

  return [
    `[STRATEGY] Version ${version.n}, written ${version.at}. This is the version that builds.`,
    change ? `Changed from the last version: ${change}` : null,
    factLines(withMoney(rest, currency)).join("\n"),
    ["ADS", ...adLines(ads)].join("\n"),
    ["FINDINGS IT RESTS ON", ...findings.map((f) => `- ${f.claim} (${f.source})`)].join("\n"),
    ["NUMBERS (every figure you state comes from here)", ...factLines(withMoney(version.math, currency), "  ")].join("\n"),
    version.warnings?.length ? [
      // ⚠️ PRINTED UNDER THE HANDOFF WORD FOR WORD, so this is what to reason from rather
      // than a list to recite. Asking for them is what lost two of four — see
      // renderTradeoffs.
      "THE TRADEOFFS IN THIS PLAN. These are appended to your handoff message automatically,"
      + " so do not repeat them. Lead with the one that most changes what the owner would do:",
      ...version.warnings.map((w) => `- ${w.say}`),
    ].join("\n") : null,
  ].filter(Boolean).join("\n\n");
}
