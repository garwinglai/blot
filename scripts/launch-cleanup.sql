-- launch-cleanup.sql — pre-launch wipe. Run once, via scripts/apply-sql.mjs.
--
-- KEEPS:
--   waitlist (125)                  the launch list
--   newsletter (2)                  real signups, not dogfood
--   auth.users row for team@blot.dev
--   user_profiles / user_credits / payments / credit_ledger  (billing history)
--   processed_stripe_events         webhook idempotency — dropping these allows replay double-grants
--   billing_migrations              migration marker
--   user_integrations (4)           Meta x2, Shopify, Canva — stays connected
--
-- DELETES:
--   one named signup account and every row of theirs (auth.users ON DELETE CASCADE)
--   all of team@blot.dev's campaigns, plans, chats, assets, creatives, analytics
--   all global caches and system logs
--
-- Meta side is untouched: the 26 campaigns stay paused in the ad accounts.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Children with NO ACTION foreign keys must go before their parents.
-- ---------------------------------------------------------------------------
DELETE FROM plan_checkpoints;
DELETE FROM product_learnings;

-- ---------------------------------------------------------------------------
-- 2. Creative + campaign tree. Order matters: cohort drafts and ad rows hang off
--    campaign_plans, meta_ad_versions hangs off meta_ads and ad_creatives.
--    (creative_experiments and generated_ads were dropped 2026-10-29.)
-- ---------------------------------------------------------------------------
DELETE FROM creative_cohort_drafts;
DELETE FROM meta_ad_versions;
DELETE FROM meta_ads;
DELETE FROM ad_creatives;
DELETE FROM canvas_sessions;
DELETE FROM campaign_plans;
DELETE FROM campaigns;

-- ---------------------------------------------------------------------------
-- 3. Analytics / learning ledgers.
-- ---------------------------------------------------------------------------
DELETE FROM analysis_ledger;
DELETE FROM campaign_metrics_daily;
DELETE FROM campaign_metrics_breakdowns;
DELETE FROM campaign_funnel_daily;
DELETE FROM campaign_health_scores;
DELETE FROM diagnosis_results;
DELETE FROM decision_log;
DELETE FROM lifecycle_actions;
DELETE FROM test_evaluations;
DELETE FROM pixel_health_snapshots;
DELETE FROM shopify_orders_daily;
DELETE FROM customer_lists;
DELETE FROM notifications;

-- ---------------------------------------------------------------------------
-- 4. Chat + assets. chat_messages cascades from conversations.
-- ---------------------------------------------------------------------------
DELETE FROM conversations;
DELETE FROM assets;
DELETE FROM saved_competitor_ads;

-- ---------------------------------------------------------------------------
-- 5. Business profile tree. branding + business_economics cascade from
--    business_profiles; product_reviews cascades from products.
-- ---------------------------------------------------------------------------
DELETE FROM product_reviews;
DELETE FROM products;
DELETE FROM business_economics;
DELETE FROM branding;
DELETE FROM business_profiles;

-- ---------------------------------------------------------------------------
-- 6. Dogfood self-review. consent_public = true, so this would be eligible to
--    surface publicly at launch. It is our own account reviewing our own product.
-- ---------------------------------------------------------------------------
DELETE FROM testimonials;
DELETE FROM feedback;

-- ---------------------------------------------------------------------------
-- 7. Global caches + system logs. No user data, all regenerates on demand.
-- ---------------------------------------------------------------------------
DELETE FROM funnel_estimate_cache;
DELETE FROM benchmark_research_cache;
DELETE FROM platform_benchmarks;
DELETE FROM cron_metrics;
DELETE FROM event_logs;

-- ---------------------------------------------------------------------------
-- 8. The one non-team signup. Cascades user_profiles, user_credits,
--    credit_ledger, business_profiles, conversations and the rest.
--    Substitute the address at run time — a real user's email does not belong
--    in git history. The runner (launch-cleanup.mjs) takes PURGE_USER_ID.
-- ---------------------------------------------------------------------------
-- DELETE FROM auth.users WHERE email = '<address>';

-- ---------------------------------------------------------------------------
-- 9. Guard: fail the whole transaction if the keepers were touched.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n_wait   int; n_news int; n_users int; n_pay int; n_ledger int; n_integ int; n_stripe int;
BEGIN
  SELECT count(*) INTO n_wait   FROM waitlist;
  SELECT count(*) INTO n_news   FROM newsletter;
  SELECT count(*) INTO n_users  FROM auth.users;
  SELECT count(*) INTO n_pay    FROM payments;
  SELECT count(*) INTO n_ledger FROM credit_ledger;
  SELECT count(*) INTO n_integ  FROM user_integrations;
  SELECT count(*) INTO n_stripe FROM processed_stripe_events;

  IF n_wait <> 125 THEN RAISE EXCEPTION 'waitlist changed: expected 125, got %', n_wait; END IF;
  IF n_news <> 2   THEN RAISE EXCEPTION 'newsletter changed: expected 2, got %', n_news; END IF;
  IF n_users <> 1  THEN RAISE EXCEPTION 'auth.users: expected 1, got %', n_users; END IF;
  IF n_pay <> 17   THEN RAISE EXCEPTION 'payments changed: expected 17, got %', n_pay; END IF;
  IF n_integ <> 4  THEN RAISE EXCEPTION 'integrations changed: expected 4, got %', n_integ; END IF;
  IF n_stripe <> 66 THEN RAISE EXCEPTION 'stripe events changed: expected 66, got %', n_stripe; END IF;
  -- Austin had 3 ledger rows; 2941 - 3 = 2938 must survive.
  IF n_ledger <> 2938 THEN RAISE EXCEPTION 'credit_ledger: expected 2938, got %', n_ledger; END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'team@blot.dev') THEN
    RAISE EXCEPTION 'team@blot.dev was deleted';
  END IF;
END $$;

COMMIT;
