-- Convert branding.scraped_pages from TEXT[] (URL list) to JSONB array of
-- {url, markdown, fetched_at} objects. Persisting the markdown lets us
-- regenerate derived feedstock fields (pain_points, use_cases, brand_story,
-- positioning_notes, brand_voice_examples) at any time without re-scraping,
-- and lets the angle generation pipeline cite landing-page text verbatim
-- as anchors.
--
-- Postgres disallows subqueries inside ALTER COLUMN ... USING, so the
-- conversion runs as: add new column → backfill via UPDATE (where subqueries
-- ARE allowed) → drop old column → rename. Existing rows held only URL
-- strings, which we preserve as {url, markdown:null, fetched_at:null}
-- placeholders — they keep working, and the next import refreshes them with
-- real markdown.

ALTER TABLE branding
  ADD COLUMN scraped_pages_new JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE branding
SET scraped_pages_new = CASE
  WHEN scraped_pages IS NULL OR cardinality(scraped_pages) = 0 THEN '[]'::jsonb
  ELSE COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object('url', u, 'markdown', NULL, 'fetched_at', NULL)
      )
      FROM unnest(scraped_pages) AS u
      WHERE u IS NOT NULL AND u <> ''
    ),
    '[]'::jsonb
  )
END;

ALTER TABLE branding DROP COLUMN scraped_pages;
ALTER TABLE branding RENAME COLUMN scraped_pages_new TO scraped_pages;

COMMENT ON COLUMN branding.scraped_pages IS
  'JSONB array of {url, markdown, fetched_at} objects for pages crawled during brand import. Markdown is preserved so derived feedstock + angle anchors can be regenerated without re-scraping.';
