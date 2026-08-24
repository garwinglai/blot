-- ============================================================
-- admin_push_subscriptions — one row per admin DEVICE that has agreed to
-- receive web push. The founder's phone, mostly.
--
-- A Web Push subscription is a triple issued by the browser's push service
-- (FCM on Android, Mozilla autopush on Firefox, Apple on Safari):
--   endpoint  the URL to POST an encrypted message to
--   p256dh    the device's public key, used to encrypt the payload to it
--   auth      a shared secret mixed into that encryption
-- All three are meaningless without the other two, and none of them is a
-- credential for anything else — the worst an endpoint alone buys an attacker
-- is the ability to send an EMPTY push, and only if they also hold our VAPID
-- private key. They are still device identifiers, so this table is service-role
-- only (see the RLS note below).
--
-- endpoint is the natural key and is UNIQUE. Browsers re-issue the same endpoint
-- for the same registration, and the subscribe route upserts on it, so opening
-- the admin app twice on one phone updates a row instead of stacking duplicates
-- that would each fire their own copy of every notification.
--
-- user_id CASCADEs, unlike survey_responses. There is nothing to learn from a
-- push subscription whose account is gone — the endpoint is dead the moment the
-- person can no longer sign in, and keeping it would only mean sending to a
-- device that 410s forever.
--
-- RLS is ON with NO POLICIES, deliberately, matching survey_responses. Nothing
-- reads or writes this as the signed-in user: /api/admin/push/* uses the secret
-- key behind requireAdmin(), and service_role has BYPASSRLS. No policy means
-- every other role is denied, which is what you want for a table holding device
-- identifiers.
--
-- No extra indexes. The sender's only query is "give me every row" — there are
-- as many rows here as the team has phones.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.admin_push_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email        TEXT,
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);

ALTER TABLE public.admin_push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Defense in depth. RLS with no policies already denies these roles; this keeps
-- it true if someone later adds a policy without thinking it through.
REVOKE ALL ON public.admin_push_subscriptions FROM anon, authenticated;

COMMENT ON TABLE public.admin_push_subscriptions IS
  'Web Push subscriptions for admin devices. Written by /api/admin/push/subscribe, read by services/push/sendAdminPush.js. Rows are deleted automatically when the push service returns 404/410 (subscription expired).';

COMMENT ON COLUMN public.admin_push_subscriptions.endpoint IS
  'Push service URL for this device. Natural key — upserted on, so re-subscribing the same browser updates rather than duplicates.';

COMMENT ON COLUMN public.admin_push_subscriptions.auth IS
  'Shared secret from the browser subscription, not a Blot auth token. Half of the payload encryption input, alongside p256dh.';

COMMENT ON COLUMN public.admin_push_subscriptions.last_used_at IS
  'Last time a push to this endpoint was accepted. Only signal for spotting a device that stopped receiving without ever returning 410.';

-- Down (manual):
--   DROP TABLE public.admin_push_subscriptions;
