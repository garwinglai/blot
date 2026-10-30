/**
 * Turn a thrown Meta API error into a plain, actionable message for the user.
 *
 * The Meta client (integrations/meta) already surfaces Meta's own `error_user_msg`
 * when present, which is usually clear. This adds a fallback map for the common
 * launch / execute failures where Meta returns only a generic message ("Invalid
 * parameter") — so a policy rejection, budget minimum, disabled account, or payment
 * error reads as something the user can act on, instead of a raw string or a vague
 * "something broke." Used at the money moments (push, campaign-action execute).
 */

// Meta error_subcode → actionable message, for the cases Meta doesn't self-explain.
const SUBCODE_MESSAGES = {
  1885183: "Your Meta app is still in development mode, so ads can't be created yet. This clears once your app is approved.",
  1359188: "Your Meta ad account has no valid payment method. Add one in Meta Billing, then try again.",
};

// When there's no clean subcode, match the raw Meta message text to a category.
const TEXT_RULES = [
  { test: /budget.*(greater than|at least|minimum|too low)|minimum.*budget/i, msg: "Your budget is below Meta's minimum for this campaign. Raise it and try again." },
  { test: /payment|funding|billing|credit card/i, msg: "There's a billing problem on your Meta ad account. Add or fix your payment method in Meta Billing, then try again." },
  { test: /disabled|restricted|not active|account.*review/i, msg: "Your Meta ad account isn't active (it may be restricted or under review). Resolve it in Meta Business settings, then try again." },
  { test: /policy|disapprove|not allowed|prohibited|violat/i, msg: "Meta flagged this for a policy reason. Review the ad content and landing page against Meta's advertising policies, then try again." },
];

// Meta's rate limits (613 "1 call per 30 seconds", 17/80004 per-account, 4/32 app-wide). Its raw
// text ("(#613) Calls to this API have exceeded the concurrent request rate limit") reached the
// approval card verbatim in dogfood. Nothing is wrong with the change: it only needs a pause.
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80004]);
const RATE_LIMITED = "Meta limits how quickly changes can be made in a row. Nothing was changed. Wait about 30 seconds, then approve again.";

const GENERIC = "Meta couldn't complete this action. Check the campaign in Meta Ads Manager, then try again.";

export function humanizeMetaError(err) {
  if (!err) return GENERIC;
  const meta = err.metaError || {};
  const subcode = err.subcode || meta.error_subcode;
  if (subcode && SUBCODE_MESSAGES[subcode]) return SUBCODE_MESSAGES[subcode];
  if (RATE_LIMIT_CODES.has(Number(err.code ?? meta.code))) return RATE_LIMITED;

  // Meta's own user-facing message is usually the clearest — prefer it when present.
  if (meta.error_user_msg) {
    return meta.error_user_title ? `${meta.error_user_title}: ${meta.error_user_msg}` : meta.error_user_msg;
  }

  const raw = (err.message || meta.message || "").trim();
  for (const rule of TEXT_RULES) {
    if (rule.test.test(raw)) return rule.msg;
  }
  // Meta's opaque "(#100) Invalid parameter" family isn't actionable — genericize it.
  if (!raw || /invalid parameter|unknown error|#100\b/i.test(raw)) return GENERIC;
  return raw;
}
