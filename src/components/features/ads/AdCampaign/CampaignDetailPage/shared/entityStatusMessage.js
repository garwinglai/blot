/**
 * What to tell the owner after they flip a campaign, an ad set or an ad on or off.
 *
 * ⚠️ "ON" AND "DELIVERING" ARE NOT THE SAME FACT, and this is where that stops
 * being a lie. Switch an ad on while its ad set is paused and Meta stores the
 * ad as ACTIVE and keeps its effective status at ADSET_PAUSED: the toggle is
 * on, the money is not moving, and a plain "Ad is live" would be false. Every
 * case where the switch and the delivery disagree gets its own sentence naming
 * what is actually holding it, because "not delivering" on its own tells the
 * owner nothing they can act on.
 *
 * Pure, so it can be tested against Meta's real effective_status vocabulary
 * without a network call. Callers pass what Meta returned, never what they
 * asked for.
 */

const NOUN = { campaign: "Campaign", adset: "Ad set", ad: "Ad" };

// Meta's effective_status values that mean "the switch is on, something
// upstream is holding it". Phrased per level: for an ad, CAMPAIGN_PAUSED points
// at an ancestor; for the campaign itself, the same value means Meta stopped it.
const BLOCKED = {
  CAMPAIGN_PAUSED: {
    campaign: "Meta has it paused",
    adset: "the campaign is paused",
    ad: "the campaign is paused",
  },
  ADSET_PAUSED: {
    campaign: "its ad sets are paused",
    adset: "it is paused",
    ad: "its ad set is paused",
  },
  PENDING_BILLING_INFO: { _: "Meta needs a payment method" },
};

// On, and Meta is working through something of its own. Not a problem to fix,
// but not spending yet either, so it still can't read as "live".
const WAITING = {
  PENDING_REVIEW: "Meta is reviewing it",
  PREAPPROVED: "Meta is reviewing it",
  IN_PROCESS: "Meta is still setting it up",
};

/**
 * @param {object} args
 * @param {"campaign"|"adset"|"ad"} args.level
 * @param {"ACTIVE"|"PAUSED"} args.requested — what the owner asked for.
 * @param {string|null} args.effectiveStatus — what Meta says it is doing now.
 * @returns {{ message: string, tone: "default"|"warn" }}
 */
export function statusToastFor({ level, requested, effectiveStatus }) {
  const noun = NOUN[level] || "Ad";

  if (requested === "PAUSED") {
    return { message: `${noun} paused. It stops spending now.`, tone: "default" };
  }

  if (effectiveStatus === "DISAPPROVED") {
    return { message: `Meta disapproved this ${noun.toLowerCase()}, so it will not run.`, tone: "warn" };
  }

  const blocked = BLOCKED[effectiveStatus];
  if (blocked) {
    return {
      message: `${noun} is on, but ${blocked[level] || blocked._} so nothing delivers yet.`,
      tone: "warn",
    };
  }
  if (WAITING[effectiveStatus]) {
    return { message: `${noun} is on. ${WAITING[effectiveStatus]}.`, tone: "warn" };
  }
  if (effectiveStatus === "WITH_ISSUES") {
    return { message: `${noun} is on, but Meta flagged an issue with it.`, tone: "warn" };
  }
  if (effectiveStatus === "ACTIVE") {
    return { message: `${noun} is live and spending.`, tone: "default" };
  }
  // Meta answered with something outside the vocabulary we know, or we never
  // got to read it back. Say only what we can stand behind: the switch moved.
  return { message: `${noun} is on.`, tone: "default" };
}

/**
 * Is the switch itself on, from Meta's own configured_status?
 *
 * ⚠️ NEVER DERIVE THIS FROM effective_status. A perfectly ACTIVE ad set under a
 * paused campaign reads CAMPAIGN_PAUSED, so a toggle wired to effective status
 * snaps itself back off the moment the owner turns it on, and no amount of
 * clicking makes it stick.
 */
export function isSwitchedOn(entity) {
  return entity?.configuredStatus === "ACTIVE";
}
