-- ============================================================
-- done_for_you_requests: one row per "run my ads for me" request.
--
-- Sent from the third pricing card on the landing page (origin 'landing') or the
-- card in Settings > Billing (origin 'billing'). Read by a human; nothing in the
-- product reads it. The notification email to team@blot.dev is the receipt, and
-- the route sends it even if this insert fails, so this table is the record, not
-- the alert.
--
-- RLS on with NO policies: unreachable except with the service key, so the
-- server route is the entire access surface.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.done_for_you_requests (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Set when the request came from inside the app. SET NULL so deleting an
  -- account never blocks on, or deletes, a sales lead.
  user_id                   UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  name                      TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- As typed, for replying to. email_normalized is lowercased + trimmed and is
  -- the only column the duplicate check reads.
  email                     TEXT NOT NULL CHECK (char_length(email) <= 320),
  email_normalized          TEXT NOT NULL,
  business_name             TEXT NOT NULL CHECK (char_length(business_name) BETWEEN 1 AND 120),
  website_url               TEXT NOT NULL CHECK (char_length(website_url) <= 500),

  -- The onboarding survey's three questions. Values are the `value` keys in
  -- src/lib/onboarding/surveyOptions.js. Text, not enums, so re-cutting an
  -- option list never needs a migration.
  acquisition_source        TEXT,
  acquisition_source_other  TEXT CHECK (char_length(acquisition_source_other) <= 200),
  ads_managed_by            TEXT,
  monthly_ad_budget         TEXT,

  origin                    TEXT NOT NULL CHECK (origin IN ('landing', 'billing')),
  ip_hash                   TEXT,

  -- 'new' until someone moves it by hand.
  status                    TEXT NOT NULL DEFAULT 'new'
);

ALTER TABLE public.done_for_you_requests ENABLE ROW LEVEL SECURITY;

-- The duplicate check: "has this email asked in the last day?"
CREATE INDEX IF NOT EXISTS done_for_you_requests_email_idx
  ON public.done_for_you_requests (email_normalized, created_at DESC);

-- The per-IP rate limit on the public form.
CREATE INDEX IF NOT EXISTS done_for_you_requests_ip_idx
  ON public.done_for_you_requests (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;
