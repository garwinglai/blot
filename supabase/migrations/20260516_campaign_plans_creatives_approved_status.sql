-- Replace the campaign_plans.status enum with the wizard's actual state machine:
-- draft → approved → creatives_approved → pushed.
--
-- 'images_pending' and 'ready' were defined in the original migration but no
-- active code path ever wrote them. Rows that drifted into 'ready' had
-- creatives assigned and are functionally the new 'creatives_approved'; rows
-- in 'images_pending' had no creative approval and collapse back to 'approved'.

UPDATE campaign_plans SET status = 'approved'           WHERE status = 'images_pending';
UPDATE campaign_plans SET status = 'creatives_approved' WHERE status = 'ready';

ALTER TABLE campaign_plans DROP CONSTRAINT campaign_plans_status_check;
ALTER TABLE campaign_plans ADD  CONSTRAINT campaign_plans_status_check
  CHECK (status IN ('draft', 'approved', 'creatives_approved', 'pushed'));

COMMENT ON TABLE campaign_plans IS 'Structured campaign plans from Plan Agent; status: draft→approved→creatives_approved→pushed';
