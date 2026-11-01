/**
 * [THIS PLAN]: a draft's ads by number, the one open in the editor marked, and what the plan holds
 * (offer, signal, pictures, learnings). Data for a draft with an ad open, beside [THE WORK]. Pure.
 *
 * ⚠️ MOVED OUT OF THE DRAFT EDITOR'S OWN PROMPT (step 5 of the one-agent simplification, 2026-10-31).
 * That prompt is gone; its data stays, as one block beside the one prompt every turn uses.
 */
import { renderAnchorBlock } from "@/lib/ai/agents/blot/contextBlocks/creativePhase";

function buildPlanContextLines(cp) {
  const summary = cp.planSummary || {};
  const lines = ["[THIS PLAN]"];
  if (summary.product) lines.push(`Product: ${summary.product}`);
  if (summary.objective) lines.push(`Objective: ${summary.objective}`);
  if (summary.dailyBudget) lines.push(`Budget: ${summary.dailyBudget}`);
  // The confirmed OFFER is a live fact, not just an available strategy. When a
  // promo runs, the ads must carry it — either as an offer-led angle or woven
  // into every ad's close. Surfacing it here is what makes the `offer`
  // angle_strategy legitimately usable (it's gated on "a real promotion exists").
  if (summary.offer?.description) {
    // Both spellings: the plan schema writes the singular, and plan rows built
    // before readCreativeOffer was corrected carry the plural.
    const who = (summary.offer.new_customer_only || summary.offer.new_customers_only)
      ? " (new customers only — keep the copy honest about that)" : "";
    // Pinned to one ad, or campaign-wide? It changes which ads may say it, so it
    // has to be stated — the copy for every other ad is written without it.
    const scope = Number.isInteger(summary.offer.applies_to_ad_index)
      ? ` It is pinned to Ad ${summary.offer.applies_to_ad_index + 1} ONLY — no other ad mentions it, so each one argues its own angle.`
      : " It reaches EVERY ad's copy automatically.";
    lines.push(`Offer: "${summary.offer.description}"${who} — a REAL promotion is running on this campaign.${scope} You may also build one offer-led angle (the \`offer\` strategy is unlocked because this promo is real). Don't force it into every angle.`);
  }
  if (summary.adCount != null) lines.push(`Ads to test (set in the plan — don't re-ask): ${summary.adCount}`);

  // ANGLE DECISION CONTEXT: the plan committed only the ad count. Blot decides how many angles
  // those ads split across, sized from the signal facts below. A plan that already carries an
  // angle count shows it as settled instead.
  if (summary.anglesPlanned != null && summary.anglesPlanned > 0) {
    lines.push(`Angles: ${summary.anglesPlanned}, already decided. Build to these.`);
  } else {
    const sig = summary.signal || {};
    lines.push("Angles: NOT decided yet — YOU decide how many to test from the signal below (angles ≤ ads; ~2 ads per angle is a healthy head-to-head; lean conservative).");
    if (typeof sig.projectedConversionsPerWeek === "number") {
      lines.push(`- Projected sales/week: ~${Math.round(sig.projectedConversionsPerWeek)} (an angle reads cleanly at ~50 sales/week per ad set).`);
    }
    if (sig.clearsLearningPhase === false) {
      lines.push("- This budget does NOT clear the learning phase — it's sub-threshold. Test ONE angle (the ads are execution variants of it); there isn't volume to read multiple angles. Be honest with the user that you're testing one angle hard, not spreading thin.");
    } else if (sig.clearsLearningPhase === true) {
      const cells = typeof sig.affordableCleanCells === "number" ? sig.affordableCleanCells : null;
      const cellNote = cells && cells >= 3
        ? ` Volume supports reading several distinct angles (~${cells}) — still cap near ad_count/2 and ~4-5 max.`
        : " Modest volume — 2-3 angles, each ideally ~2 ads.";
      lines.push(`- This budget clears the learning phase.${cellNote}`);
    }
  }

  const planAssets = cp.planAssetCount || 0;
  const productImageCount = cp.productImageCount || 0;
  const shared = Array.isArray(cp.providedImages) ? cp.providedImages.filter(Boolean) : [];
  const productTitle = summary.product || null;
  const addImageLink = productTitle
    ? `[Add a product photo](/panel/products?searchQuery=${encodeURIComponent(productTitle)})`
    : "[Add a product photo](/panel/products)";
  lines.push("");
  lines.push("Images for this campaign (the product image is the base of every creative — used automatically when one is on file; beyond the product's own image, don't pull other library assets on your own):");
  if (shared.length > 0) {
    lines.push(`- The owner shared ${shared.length} image(s) for it: what each one is, is in [SHARED IMAGES].`);
  } else if (planAssets > 0) {
    lines.push(`- The user attached ${planAssets} image(s) to this campaign — factor them in. The product image is the base; these are additions you can build the style around.`);
  } else if (productImageCount > 0) {
    lines.push("- The product image is on file and used as the base automatically — you're ready to build, don't wait for anything. As a nice-to-have (not a blocker), invite the user to share a competitor or reference ad whose look they like so you can match that proven style; most users don't think to, so it's worth a brief mention. Never reach into their asset library or catalog for other assets on your own.");
  } else {
    /**
     * ⚠️ THIS SAID "there's nothing to build from yet" AND THAT IS FALSE.
     * Text-to-image generation shipped (services/fal/generateImage.js) — Blot
     * builds ads with no product image every day, and for software, services
     * and most SaaS an ad without a product shot is the normal case, not a
     * degraded one. Blot repeated the line to a live user planning a SaaS
     * campaign: "no product image on file, which means I can't generate
     * creatives yet", handing them homework to fix a blocker that does not
     * exist. Same dead-end this prompt already forbids for service businesses
     * ("it is work they don't need to do, and it isn't even true").
     */
    lines.push(`- NO PRODUCT IMAGE IS ON FILE and nothing's been shared. YOU CAN STILL BUILD — never say you can't make creatives without one, because you can, and it dead-ends a user who may have nothing to add. What a real photo buys is a more concrete ad, so mention it ONCE as a nice-to-have with this exact link — ${addImageLink} — and then get on with building. Weigh it by what they sell: for a PHYSICAL product people want to see the thing, so make the ask properly and say the ads will be stronger with it; for SOFTWARE, SaaS or a SERVICE a productless ad is completely standard, so mention a screenshot in passing and move on. If they add one later you'll pull it in automatically. Don't ask them to paste it into chat, and never pull from their asset library on your own.`);
  }


  const cs = cp.cohortState;
  if (cs && cs.total > 0) {
    lines.push("");
    lines.push(`Ads filled: ${cs.complete} of ${cs.total} (${cs.empty} empty). make_ads with action draft_rest fills every open one.`);
  }

  // The per-box roll call. Without it Blot can't see WHICH reasons the campaign
  // already tests, so a newly added ad drifts into an angle (or a hook) an
  // existing ad already owns — the exact failure the diversity rules exist to
  // stop. Ordered by ad_index, which is also the build order.
  const activeIdx = typeof cp.activeAdIndex === "number" ? cp.activeAdIndex : null;
  const boxRows = Array.isArray(cp.boxPlan?.rows) ? cp.boxPlan.rows : [];
  if (boxRows.length > 0) {
    const emptyRows = boxRows.filter((r) => r.status !== "complete");
    lines.push("");
    // Both numberings on every row: the user says "Ad 3", the tools take
    // ad_index 2. Showing only the raw index made a request for "Ad 3" look like
    // an ad that didn't exist, and Blot created boxes to satisfy it.
    lines.push("Ads in this campaign (name → the ad_index tools take). No ad may repeat an angle or hook another already owns:");
    boxRows.forEach((r) => {
      // Marking the open box ON its own row is what makes it win. As a separate
      // paragraph further down it kept losing to this list, where Ad 1 is simply
      // read first: the user pressed build on Ad 3 and Blot answered about Ad 1.
      const open = activeIdx != null && r.ad_index === activeIdx ? "  ← OPEN IN THE EDITOR" : "";
      lines.push(`- Ad ${r.ad_index + 1} → ad_index ${r.ad_index}: ${r.angle_label || "no angle yet"} (${r.status})${open}`);
    });
    if (emptyRows.length > 0) {
      lines.push(
        `Empty and ready to build: ${emptyRows.map((r) => `Ad ${r.ad_index + 1} (ad_index ${r.ad_index})`).join(", ")}. `
        + "Build into one of these; edit_plan with action add_ad is only for when every ad is already built.",
      );
    }
  }

  // THE OPEN AD OUTRANKS EVERYTHING ELSE on the page. It sits directly under the
  // roll call because that's the list it has to beat — "this ad", "build it",
  // "that one" all mean the open box, never the first empty one.
  if (activeIdx != null) {
    const activeRow = boxRows.find((r) => r.ad_index === activeIdx) || null;
    const named = `Ad ${activeIdx + 1} (ad_index ${activeIdx})`;
    lines.push("");
    lines.push(
      `THE AD IN SCOPE: the user has ${named} open in the editor`
      + `${activeRow?.angle_label ? `, the "${activeRow.angle_label}" angle` : ""}. `
      + `Every unqualified per-ad request this turn — "build this ad", "regenerate it", "make it warmer" — means ${named} `
      + "and nothing else. It is NOT the first empty box in the list above, and NOT the ad you last worked on. "
      + `Pass ad_index ${activeIdx} unless the user names a different ad by number, `
      + `build it with ITS OWN angle (never another ad's), and call it "Ad ${activeIdx + 1}" when you talk about it.`,
    );
  }

  const pl = cp.pastLearnings;
  if (pl) {
    lines.push("");
    lines.push(`Past learnings: ${pl.campaignCount} prior campaign(s) on this product.`);
    if (pl.winningAngles?.length) lines.push(`- Won before: ${pl.winningAngles.join(", ")} (lead with these, but don't repeat forever — creative fatigues).`);
    if (pl.losingAngles?.length) lines.push(`- Lost before: ${pl.losingAngles.join(", ")} (avoid).`);
  } else {
    lines.push("");
    lines.push("Past learnings: none — fresh test. Span awareness levels in your angles.");
  }

  const comp = cp.compliance;
  if (comp && (comp.critical?.length || comp.warning?.length)) {
    lines.push("");
    lines.push(`Compliance in scope (${comp.industryLabel}): screen hooks/copy against these and flag risky claims inline with a compliant alternative — never block, the user decides.`);
    (comp.critical || []).forEach((r) => lines.push(`- CRITICAL: ${r.title}`));
    (comp.warning || []).forEach((r) => lines.push(`- WARNING: ${r.title}`));
  }

  return lines.join("\n");
}


/** The whole data block for a draft in scope: the plan's lines, and the anchors when there are any. */
export function renderThisPlan(creativePhase) {
  const cp = creativePhase || {};
  const anchors = renderAnchorBlock(cp.voiceAnchors || [], cp.anchorGaps || []);
  return [buildPlanContextLines(cp), anchors].filter(Boolean).join("\n\n");
}
