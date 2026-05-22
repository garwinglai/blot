-- ============================================================
-- branding feedstock extensions
--
-- Why: In the Advantage+ era, structured customer_persona is
-- partially backwards — Meta's algo discovers buyers from who
-- responds to creative. Persona is OUTPUT of testing, not
-- INPUT. We capture angle FEEDSTOCK instead — context the LLM
-- uses to reason about who might respond.
--
-- These fields populate the LLM system prompt during creative
-- generation. Auto-derived from Firecrawl scrape + product
-- reviews where possible; user completes via BrandKitPanel.
-- See project_brand_context_feedstock memory.
-- ============================================================

-- Problems the product solves (array of free-text strings).
-- Auto-derive priority: reviews > product descriptions > Firecrawl scrape.
ALTER TABLE branding ADD COLUMN IF NOT EXISTS pain_points JSONB DEFAULT '[]'::jsonb;

-- Situations the product is used in (array of free-text strings).
-- Auto-derive priority: reviews > "how to use" sections > FAQs.
ALTER TABLE branding ADD COLUMN IF NOT EXISTS use_cases JSONB DEFAULT '[]'::jsonb;

-- Founder/origin narrative. Enables founder-angle hooks
-- ("I built this for my mom" type creative).
-- Auto-derive from About / Story / Founder pages on the brand
-- website.
ALTER TABLE branding ADD COLUMN IF NOT EXISTS brand_story TEXT;

-- Free-form positioning notes. INTENTIONALLY NOT a structured
-- enum — lets the LLM read intent without forcing users into
-- rigid categories. Examples: "Premium science-led, position
-- against drugstore alternatives", "Mass-market, lean into
-- value + accessibility".
ALTER TABLE branding ADD COLUMN IF NOT EXISTS positioning_notes TEXT;

-- Restricted topics — compliance only, NOT taste. Array of
-- { topic, reason } objects. Examples:
-- [{ "topic": "weight-loss claims", "reason": "no FDA backing" },
--  { "topic": "named competitor X", "reason": "legal" }]
ALTER TABLE branding ADD COLUMN IF NOT EXISTS restricted_topics JSONB DEFAULT '[]'::jsonb;

-- 3-5 actual brand sentences showing how the brand sounds. The
-- single highest-leverage field for brand voice — examples
-- calibrate LLM tone better than adjective lists. Per
-- Anthropic's prompting best practices, examples beat
-- descriptions.
ALTER TABLE branding ADD COLUMN IF NOT EXISTS brand_voice_examples TEXT[] DEFAULT '{}'::text[];

COMMENT ON COLUMN branding.pain_points IS
  'JSONB array of strings. Problems the product solves. Gold-standard source: product reviews (customers literally say why they bought). Feeds LLM creative generation prompts.';

COMMENT ON COLUMN branding.use_cases IS
  'JSONB array of strings. Situations the product is used in. Auto-derive from reviews + product copy.';

COMMENT ON COLUMN branding.brand_story IS
  'Founder / origin narrative. Powers founder-angle creative hooks.';

COMMENT ON COLUMN branding.positioning_notes IS
  'Free-form positioning text. NOT a structured enum — LLM reads intent. Premium vs mass, science vs story, key differentiator, competitive context.';

COMMENT ON COLUMN branding.restricted_topics IS
  'JSONB array of { topic, reason }. Compliance only, not taste. Examples: weight-loss claims without FDA backing, named competitors for legal reasons.';

COMMENT ON COLUMN branding.brand_voice_examples IS
  'Array of 3-5 actual brand sentences. Highest-leverage brand-voice signal — examples calibrate LLM tone better than adjective lists.';
