-- Phase 3C: Add 'rejected' to generated_ads status for Meta webhook ad rejections
ALTER TABLE generated_ads DROP CONSTRAINT IF EXISTS generated_ads_status_check;
ALTER TABLE generated_ads ADD CONSTRAINT generated_ads_status_check
  CHECK (status IN ('generating', 'generated', 'decomposed', 'editing', 'exported', 'failed', 'rejected'));
