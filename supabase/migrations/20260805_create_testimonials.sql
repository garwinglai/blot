-- ============================================================
-- testimonials — first-party review a user leaves about Blot,
-- collected in-app and rewarded with credits.
--
-- Why first-party: G2 and Capterra forbid vendors submitting
-- reviews on a user's behalf, and both forbid vendor-funded
-- incentives outside their own approved programs. So the
-- incentivized review lives here, on our own surface, where we
-- own the text outright and can use it in marketing. The G2 ask
-- is a separate, unincentivized prompt (Track B, not this table).
--
-- ONE ROW PER USER (user_id UNIQUE). The row is created when the
-- prompt is first shown and mutated in place through dismissals
-- and the eventual submission. Callers claim the submission with
--   UPDATE ... WHERE user_id = $1 AND submitted_at IS NULL
-- and grant credits only if a row comes back — the same
-- conditional-claim lock grantReferralReward uses, so a retry or
-- a double-submit can never grant twice.
--
-- incentivized: stored per row so the FTC-required disclosure can
-- render automatically wherever the quote is published. Defaults
-- true because every testimonial collected through this flow is
-- credit-rewarded; a hand-entered one can set it false.
--
-- consent_public: permission to ATTRIBUTE the quote, not to use it. An
-- unattributed quote needs no consent. Kept unticked by default because a
-- pre-ticked box is not valid consent under GDPR, and because whoever does
-- tick it is self-identifying as willing to go public — which makes this
-- column the warm list for G2 asks, case studies, and logo placement.
-- Nothing in the ToS grants a feedback or publicity license, so without
-- this the only path to an attributed quote is emailing the user.
--
-- trigger_reason: which moment fired the prompt —
--   'beat_break_even'  first analysis with results above break-even
--   'engaged'          14 days live + analyzed, outcome ignored
-- Kept because Track B (G2) may only ever fire on 'engaged'.
-- Gating an ask on a good outcome violates G2's guidelines, so
-- the two tracks need to diverge on this column later.
--
-- dismiss_count: the prompt returns 60 days after a dismissal,
-- but stops permanently after the second. Two asks is
-- persistence, three is nagging.
-- ============================================================

CREATE TABLE IF NOT EXISTS testimonials (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  rating            INT CHECK (rating BETWEEN 1 AND 5),
  body              TEXT,
  consent_public    BOOLEAN NOT NULL DEFAULT false,
  incentivized      BOOLEAN NOT NULL DEFAULT true,
  credits_granted   INT NOT NULL DEFAULT 0,
  trigger_reason    TEXT,
  first_prompted_at TIMESTAMPTZ,
  last_dismissed_at TIMESTAMPTZ,
  dismiss_count     INT NOT NULL DEFAULT 0,
  submitted_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Publishable quotes: submitted, consented, newest first.
CREATE INDEX IF NOT EXISTS idx_testimonials_publishable
  ON testimonials (submitted_at DESC)
  WHERE submitted_at IS NOT NULL AND consent_public = true;

ALTER TABLE testimonials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own testimonial"
  ON testimonials FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own testimonial"
  ON testimonials FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own testimonial"
  ON testimonials FOR UPDATE USING (auth.uid() = user_id);

COMMENT ON TABLE testimonials IS
  'First-party reviews of Blot collected in-app and rewarded with credits. One row per user. Not G2/Capterra reviews — those are written on their platforms and cannot be relayed.';

COMMENT ON COLUMN testimonials.consent_public IS
  'Permission to ATTRIBUTE the quote to their name and company. An unattributed quote does not need it. Doubles as the warm list for G2 asks, case studies, and logo placement.';

COMMENT ON COLUMN testimonials.incentivized IS
  'Credits were given for this review. Drives the FTC disclosure shown wherever it is published.';

COMMENT ON COLUMN testimonials.trigger_reason IS
  'Which moment fired the prompt: beat_break_even | engaged. Track B (G2) may only fire on engaged — outcome-gated asks violate G2 guidelines.';

COMMENT ON COLUMN testimonials.credits_granted IS
  'Credits actually granted, set in the same claim that sets submitted_at. Non-zero proves the grant ran.';
