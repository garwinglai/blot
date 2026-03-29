-- Allow users to mark which Shopify products they want imported during onboarding
ALTER TABLE shopify_products
  ADD COLUMN IF NOT EXISTS selected_for_import BOOLEAN DEFAULT FALSE;
