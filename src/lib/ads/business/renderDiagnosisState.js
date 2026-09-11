/**
 * The diagnosis, rendered at the TAIL of the turn.
 *
 * ## ⚠️ THIS FILE IS THE REASON THE BEAT WORKS
 *
 * Tool results do not survive the turn that produced them — `toMessages` drops them,
 * and it is the single most expensive fact about this runtime (see
 * project_tool_results_dont_survive_turns). So everything `diagnose_campaign` computed
 * is gone by the turn the angles actually get written, which is the exact turn where
 * it matters most. A refusal list that lives only in a tool result is a refusal list
 * that does not exist.
 *
 * Rendering it at the tail also buys recency. This is competing with ~6,000 tokens of
 * PLANNING_BLOCK read much earlier in the prompt, and being last is the only advantage
 * it has — the same reason renderPlanStructure and renderBeatBlock ship here.
 *
 * Pure. Returns "" when there is nothing to say, matching the contract the other two
 * grounding renderers already follow (runBlot filters empties before joining).
 */

import { diagnosisWasAgreed } from "./campaignDiagnosis";

/** Keep the block honest AND small — it rides on every planning turn after the read. */
const MAX_REFUSALS = 8;

function moneyLines(money) {
  if (!money || typeof money !== "object") return [];
  const out = [];
  if (money.break_even_cpa_display) out.push(`Break-even cost per sale: ${money.break_even_cpa_display}`);
  if (money.projected_cpa_display) {
    const conf = money.projected_confidence ? ` (${money.projected_confidence} confidence` : "";
    const src = conf && money.projected_source ? `, from ${money.projected_source})` : conf ? ")" : "";
    out.push(`Projected cost per sale: ${money.projected_cpa_display}${conf}${src}`);
  }
  if (money.daily_budget_display) out.push(`Daily budget agreed: ${money.daily_budget_display}`);
  if (money.days_to_read) out.push(`Days before this test can be read: ${money.days_to_read}`);
  return out;
}

function pageLine(page, alreadyDelivered = false) {
  if (!page || typeof page !== "object") return null;
  if (page.ok === false) {
    // ⚠️ SAY IT COULD NOT BE READ. Silence here reads as a clean bill of health, and
    // an owner who is told nothing about their page assumes it passed.
    return `Landing page: could NOT be read${page.url ? ` (${page.url})` : ""}. You have not seen this page — do not describe what is on it.`;
  }
  const bits = [];
  if (page.page_type) bits.push(`it is a ${page.page_type}`);
  if (page.verdict) bits.push(page.verdict);
  if (page.speed_label) bits.push(`loads ${page.speed_label}`);
  if (!bits.length) return null;
  const age = page.age_words ? ` Checked ${page.age_words}.` : "";
  const head = `Landing page${page.url ? ` (${page.url})` : ""}: ${bits.join("; ")}.${age} Checked against the PRODUCT RECORD, never against the ad — no ad exists yet.`;

  /**
   * ⚠️ THE FINDINGS ARE THE ANGLE MATERIAL AND THIS BLOCK USED TO THROW THEM AWAY.
   *
   * buildDiagnosisFacts stores `top_findings` and `summary`; this renderer carried
   * forward only page_type, verdict and speed_label. So the campaign paid to read the
   * landing page, and then discarded the read one turn before the angles were written.
   *
   * What was dropped on 2026-09-10 was not filler. It included "the three testimonials
   * use role labels only, with no names and no verifiable detail, which reduces their
   * weight with a skeptical cold audience" and "no price is shown until the visitor
   * scrolls past 7 screens on a phone". Both are buyer insight, both are things the
   * owner could check, and both are exactly the non-obvious angle the beat asks for and
   * never gets.
   *
   * They are findings about the PAGE, which is why they are safe to carry where the
   * brand record's buyer claims are not: Blot actually looked at this.
   */
  const findings = (page.top_findings || []).filter(Boolean).slice(0, 3);
  if (!findings.length && !page.summary) return head;

  const out = [head];
  if (page.summary) out.push(`  Read: ${page.summary}`);
  if (findings.length) {
    /**
     * ⚠️ ONCE THE READ IS ON SCREEN, THESE STOP BEING NEWS AND BECOME ANGLE MATERIAL.
     *
     * This block renders at the tail of EVERY turn after the diagnosis is proposed,
     * which is the strongest position in the prompt — and it was handing the model
     * the same three page findings, framed as "quotable", on the angles turn, the
     * pictures turn and the build turn. So Blot kept telling the owner about their
     * page load speed and their testimonials, turn after turn, and the owner's note
     * was "it's a bit repetitive."
     *
     * Dropping them is not the fix: they are the only non-obvious buyer material in
     * the whole prompt and the angles starve without them. What changes is what they
     * are FOR after the owner has read them once.
     */
    out.push(alreadyDelivered
      ? "  What costs them money on it, worst first. ⚠️ YOU HAVE ALREADY TOLD THEM ALL OF THIS — mine it for angles, never restate it. Repeating a finding they have read is not thoroughness, it is padding:"
      : "  What costs them money on it, worst first — you SAW these, so they are quotable:");
    findings.forEach((f) => out.push(`  - ${f}`));
  }
  return out.join("\n");
}

function resultLine(r) {
  const bits = [
    // What the campaign ASKED Meta for, which is not always what it counted.
    r.campaign_objective ? `ran as a ${String(r.campaign_objective).toLowerCase()} campaign` : null,
    r.cost_per_result_display ? `${r.cost_per_result_display} per ${r.event_type || "result"}` : null,
    r.spend_display ? `${r.spend_display} spent` : null,
    r.conversions != null ? `${r.conversions} result${r.conversions === 1 ? "" : "s"}` : null,
    r.killed_in_learning ? "died in the learning phase" : null,
    r.days_active != null ? `${r.days_active} days live` : null,
  ].filter(Boolean);
  return `${r.campaign || r.ad_set_name || "an unnamed campaign"}: ${bits.join(", ")}.`;
}

/**
 * Their own history — what is being used, and what is not.
 *
 * ## ⚠️ THE SET-ASIDE HALF IS NOT OPTIONAL, AND IT IS THE HALF THAT EARNS TRUST
 *
 * An owner knows what is in their own ad account. If Blot has looked at it and says
 * nothing, the only two readings available to them are that it could not see the data
 * or did not bother — and both are worse than the truth, which is usually that the
 * campaign ran five days on $24 and cannot tell anyone anything. Naming the bar and
 * the number behind it is a judgment they can check, which is the thing this product
 * is supposed to sell.
 *
 * See pastEvidence.js for how used-versus-set-aside is decided.
 */
function pastLines(past) {
  const out = [];
  const total = past.total_spend_display ? `, ${past.total_spend_display} spent in total` : "";
  out.push(
    `THEIR OWN PAST META RESULTS — ${past.count} ad set${past.count === 1 ? "" : "s"} that actually delivered`
    + ` on the account they chose${total}. Do NOT ask whether they have run ads before — you are`
    + " looking at the answer.",
  );

  if (past.used_count > 0) {
    out.push(
      `Planning from ${past.used_count === 1 ? "this one" : `these ${Math.min(past.used_count, past.used.length)}`}`
      + `${past.reliability === "strong"
        ? " — enough results behind them to read as numbers"
        : " — thin, so read them as a direction and say so"}.`
      + " THEIR numbers from THEIR account: quotable, and they outrank every benchmark here.",
    );
    past.used.forEach((r) => {
      out.push(`- ${resultLine(r)}`);
      /**
       * ⚠️ WHOSE ANSWER THIS IS. A campaign the owner linked to this product is THEIR
       * statement about their own account and can be spoken as settled. One matched on
       * where its ads pointed is OUR guess, and saying so is what lets them correct it
       * before a whole plan is built on it.
       */
      if (r.product_match === "confirmed") {
        out.push("  They linked this campaign to this product themselves, so it is the right comparison by their own word.");
      }
      if (r.role_limit) out.push(`  Only partly comparable: ${r.role_limit}.`);
      (r.caveats || []).forEach((c) => out.push(`  Say this with it: ${c}.`));
    });
  }

  if (past.set_aside_count > 0) {
    /**
     * ⚠️ SPOKEN, NOT FILTERED. This is the owner's explicit ask: if Blot found
     * campaigns and is planning from none of them, it always says so.
     */
    out.push(
      past.used_count === 0
        ? `⚠️ YOU ARE PLANNING FROM NONE OF THEIR ${past.count} PAST CAMPAIGN${past.count === 1 ? "" : "S"}, AND YOU MUST SAY SO IN THIS MESSAGE.`
          + " One sentence, their numbers, the reason, then what you are planning from instead."
          + " Never let their own history go unmentioned — they know it is there, and silence"
          + " reads as you not having looked."
        : `Set aside, and worth one line so they know you looked (${past.set_aside_count} total):`,
    );
    /**
     * ⚠️ THE NUMBERS RIDE ALONG WITH THE REASON. "Set aside: too few results" is a
     * filter note the owner cannot check. "$345 for one lead over 21 days, too few to
     * average" is a judgment they can argue with, which is the only version worth
     * saying out loud.
     */
    past.set_aside.forEach((r) => {
      out.push(`- ${resultLine(r).replace(/\.$/, "")} — set aside: ${r.why}.`);
    });
  }

  if (past.ask_which) {
    /**
     * ⚠️ ASKED ONLY WHEN THE OWNER KNOWS SOMETHING WE CANNOT. Several usable campaigns
     * measuring the SAME event get averaged silently; ones measuring different events
     * are a real question, because only they can say which campaign this one follows.
     */
    out.push(
      "⚠️ These measure different things, so which one this campaign should be read against"
      + " is THEIR call, not yours. A picker is on screen. Ask in one line which is the fair"
      + " comparison, say which you leaned toward and why, and carry on — do not stall the turn.",
    );
  }

  return out;
}

/**
 * @param {Object|null} diagnosis  the record from readCampaignDiagnosis
 * @returns {string} the block, or "" when there is nothing worth saying
 */
export function renderDiagnosisStateBlock(diagnosis) {
  if (!diagnosis?.proposed_at) return "";
  const facts = diagnosis.facts || {};
  const lines = ["[THE DIAGNOSIS — what you already read and what you agreed]"];

  // Agreement first, because it governs how every line below may be SPOKEN about.
  if (diagnosisWasAgreed(diagnosis)) {
    lines.push(
      diagnosis.outcome === "skipped"
        ? "The owner declined to work through this. It is settled — do not re-propose it."
        : `The owner ${diagnosis.outcome === "corrected" ? "corrected and agreed" : "agreed"} to this. You may refer to it as settled.`,
    );
  } else if (diagnosis.bypassed_at) {
    lines.push(
      "⚠️ NOT AGREED. This was proposed, the owner never answered, and the conversation moved"
      + " past it. Use it, but NEVER say they agreed to it and never say \"we decided\" —"
      + " nobody decided anything.",
    );
  } else {
    /**
     * ⚠️ THE NUDGE THAT LIVES AT THE TAIL, because the one in the beat block was skipped.
     *
     * Live 2026-09-10: Blot asked its question, the owner answered it, and Blot opened
     * the angles in the next message without ever calling confirm_campaign_diagnosis.
     * So the awareness call, the offer decision and the lead destination were never
     * persisted, and five minutes later propose_ad_scenes stamped the beat bypassed.
     * The tool was registered and available the whole time; the model simply did not
     * call it. This block renders on EVERY turn while the rung is open, which is the
     * one thing the beat guidance cannot do — it is replaced as soon as the beat moves.
     */
    lines.push(
      "⚠️ PROPOSED AND UNANSWERED IN STATE. If the owner has replied to this in any way —"
      + " agreed, corrected you, or waved it off — call confirm_campaign_diagnosis NOW,"
      + " in this message, and then carry on in the same message. It is one call and it is"
      + " what makes the awareness stage, the offer and the lead destination survive the"
      + " turn. Until it fires, nothing here is recorded: never say they agreed to it and"
      + " never say \"we decided\".",
    );
  }

  if (facts.objective) {
    const origin = facts.objective_origin === "user_stated"
      ? "they asked for it"
      : facts.objective_origin === "blot_inferred"
        ? "YOUR read of how the business makes money, not their words"
        : "origin unrecorded";
    lines.push(`Objective: ${facts.objective} — ${origin}.`);
  }

  /**
   * `proposed_at` IS delivery: it is stamped by diagnose_campaign, and this whole
   * block early-returns without it, so by the time anything here renders the owner
   * has read the findings once. Passed explicitly rather than assumed, so the day
   * someone renders this block earlier the flag is the thing they have to change.
   */
  const page = pageLine(facts.page, !!diagnosis.proposed_at);
  if (page) lines.push(page);

  const money = moneyLines(facts.money);
  if (money.length) lines.push(...money);

  /**
   * ⚠️ CARRIED PAST THE ANGLES ON PURPOSE. The copy step and the picture step both write
   * to this person, and both currently invent their own idea of who that is. A thesis
   * that stops at the angles turn leaves every step after it improvising again.
   */
  const t = diagnosis.buyer_thesis;
  if (t) {
    const bits = [
      t.does_today ? `does today: ${t.does_today}` : "",
      t.believes ? `believes wrongly: ${t.believes}` : "",
      t.friction ? `stuck on: ${t.friction}` : "",
      t.trigger ? `notices it when: ${t.trigger}` : "",
    ].filter(Boolean);
    if (bits.length) {
      lines.push(`The buyer, as worked out and ${diagnosisWasAgreed(diagnosis) ? "agreed" : "PROPOSED BUT NOT AGREED"}:`);
      bits.forEach((b) => lines.push(`  - ${b}`));
    }
  }

  if (diagnosis.awareness) {
    lines.push(
      `Awareness the ads are written for: ${diagnosis.awareness}.`
      + " This is ONE cohort covering a mix, not one ad set per stage — the budget funds a single"
      + " ad set out of the learning phase and splitting it means none of them are readable.",
    );
  }

  if (diagnosis.offer) {
    const o = typeof diagnosis.offer === "string" ? diagnosis.offer : diagnosis.offer?.text;
    if (o) lines.push(`Offer running: ${o}. It is CAMPAIGN-WIDE — it lands in every ad, so it is never one angle's argument.`);
  } else if (diagnosis.offer === null && diagnosisWasAgreed(diagnosis)) {
    lines.push("No offer. Full price. Do not re-propose one.");
  }

  if (diagnosis.lead_destination) {
    lines.push(`Leads are captured at: ${diagnosis.lead_destination}. Settled — do not ask again.`);
  }

  const refusals = (diagnosis.must_not_claim || []).slice(0, MAX_REFUSALS);
  if (refusals.length) {
    lines.push("");
    lines.push("MUST NOT CLAIM — these are empty in the database, so you have nothing to say about them:");
    refusals.forEach((r) => lines.push(`- ${r}`));
  }

  /**
   * ⚠️ THE STRONGEST FACT ON THIS BLOCK WHEN IT EXISTS, AND IT NEVER USED TO REACH HERE.
   *
   * Their own money, spent on their own account, on the ads they ran themselves. It
   * beats every benchmark on the page because it is not a benchmark. Live 2026-09-10
   * this account had spent $345.47 for a single lead on a campaign that died in
   * learning, and Blot — which had no way to load it — asked the owner whether they
   * had run ads before and took "i have not" at face value.
   */
  const past = facts.past_performance;
  if (past?.count > 0) {
    lines.push("");
    lines.push(...pastLines(past));
  } else if (diagnosis.first_campaign) {
    lines.push(
      "No past results: nothing for this product in Blot, and nothing on their Meta account either. "
      + "So there are no winners and nothing that 'worked before'.",
    );
  }

  return lines.join("\n");
}
