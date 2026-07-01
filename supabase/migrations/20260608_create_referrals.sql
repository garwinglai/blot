-- Referrals: a referrer earns credits when someone they referred subscribes to
-- Pro. One attribution row per referred user (set at signup via the ?ref= link).
-- The reward lands in the referrer's rollover pool (ledger reason
-- 'grant_referral') when the referred user's first Pro invoice is paid — never
-- during their trial. See grantReferralReward in src/lib/billing/credits.js.

CREATE TABLE IF NOT EXISTS referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',          -- pending | rewarded
  reward_credits integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz,
  CHECK (referrer_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);

ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

-- A user can read referrals they made. All writes go through the service role.
CREATE POLICY "read own referrals" ON referrals
  FOR SELECT USING (auth.uid() = referrer_id);
