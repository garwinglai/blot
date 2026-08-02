-- Remove the deleted outreach/leads feature tables.
-- The feature (Exa lead search + Firecrawl enrichment) was removed from the
-- codebase; these tables are orphaned. Drop order: child (leads) before
-- parent (lead_searches).
DROP TABLE IF EXISTS public.leads;
DROP TABLE IF EXISTS public.lead_searches;
