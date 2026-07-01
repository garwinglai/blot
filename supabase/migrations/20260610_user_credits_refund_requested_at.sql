-- Marks when a user has requested a refund, so the modal can tell them it's
-- already in review (and the endpoint can reject a duplicate request / second
-- founder email). Distinct from subscription_status='canceling', which a plain
-- cancel also sets. Cleared on (re)subscribe and on downgrade.
ALTER TABLE public.user_credits ADD COLUMN IF NOT EXISTS refund_requested_at timestamptz;
