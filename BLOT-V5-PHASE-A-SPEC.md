# Blot v5 — Phase A Spec: Database Substrate

**Phase:** A — Database substrate (all v5 migrations, no behavior change)
**Estimated days:** 3-4 (per master doc Section 22)
**Status:** spec drafted, awaiting founder approval before build session
**Derived from:** `BLOT-V5-ARCHITECTURE.md` (locked source of truth)
**Precedence:** if this spec contradicts the master doc, the master wins. Stop and reconcile.

---

## 0. Phase intent

This phase ships **only** the schema substrate that the rest of v5 depends on. No business logic, no analyzer changes, no UI, no plan-shape changes. The database after Phase A must:

- Accept all v5-shaped data once Phase B starts writing it.
- Keep all existing v4 reads working unchanged.
- Have nullable columns / safe defaults so v4 code paths see no behavior change.
- Be re-runnable (every migration idempotent).

The build session for Phase A writes SQL migration files and runs them. It does **not** touch JS/JSX, prompts, or playbooks.

---

## 1. Locked decisions from the master doc that affect this phase

These are verbatim references. Build session must read each in the master doc before writing migrations.

### From Section 19 — Schema additions and migrations (verbatim)

> **`campaign_plans`:**
> - ADD `playbook_versions` JSONB
> - ADD `funnel_taxonomy_id` text
> - ADD `source_industry` text
> - ADD `source_sub_niche` text
> - ADD `source_business_model` text
>
> **`lifecycle_actions`:**
> - EXTEND action_type enum: 8 → 22 types
> - ADD `re_evaluation_schedule` JSONB
> - ADD `suppression_until` timestamptz
> - ADD `meta_learning_impact` text
>
> **`diagnosis_results`:**
> - EXTEND status enum: add `auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`
>
> **`platform_benchmarks`:**
> - ADD `audience_role` text (prospecting | retention | all)
> - ADD `margin_tier` text (HIGH | MID | LOW)
> - ADD funnel-stage rate columns: `median_lpv_rate_pct`, `p25_lpv_rate_pct`, `p75_lpv_rate_pct` (and same for atc_per_lpv, purchase_per_atc)
>
> **`campaign_health_scores`:**
> - DROP `UNIQUE(user_id, campaign_id)` constraint
> - ADD `date` DATE NOT NULL
> - ADD `change_from_previous` JSONB
> - ADD index `(user_id, campaign_id, computed_at DESC)`
>
> **`plan_checkpoints`:**
> - ADD `anchored_to_action_id` UUID FK to lifecycle_actions
> - ADD `supersedes` text array
> - ADD `projected_state` JSONB
> - ADD `status` enum (scheduled | completed | superseded | cancelled)
>
> **`campaign_metrics_daily` and `campaign_funnel_daily`:**
> - ADD 8 columns each (video metrics + outbound clicks)
>
> **New tables:**
> - `pixel_health_snapshots`
> - `folklore_validation_log` (append-only)
>
> **Deprecated:**
> - `branding.learning_signals` column (compute from `product_learnings` aggregate at read time). Backfill function populates remaining stored values from product_learnings. Remove column in v5.1.
> - `branding.calibrated_metrics` column kept but enforce L2 filter rule in code (CTR/CPM only, never CVR/ATC/Purchase).

### From Section 18 — Meta API integration (verbatim, drives the 8-column list)

> **Schema additions to `campaign_metrics_daily` and `campaign_funnel_daily`:**
> - `video_3_sec_watched`, `video_thruplay_watched`, `video_p25_watched`, `video_p50_watched`, `video_p75_watched`, `video_p95_watched`, `outbound_clicks`, `unique_outbound_clicks`

### From Section 18 — pixel_health_snapshots schema (verbatim)

> **EMQ + CAPI tracking — new table `pixel_health_snapshots`:**
> - Columns: `(user_id, pixel_id, snapshot_date, emq_scores JSONB, capi_coverage JSONB, last_fired_per_event JSONB, computed_at)`
> - Weekly cron sync (EMQ doesn't change daily)

### From Section 21 — folklore_validation_log schema (verbatim)

> ```
> folklore_validation_log
>   id, rule_id, plan_id, campaign_id,
>   fired_at, observed_value, threshold, deviation_pct,
>   pre_state JSONB, post_state_5d JSONB, post_state_7d JSONB, post_state_14d JSONB,
>   user_action_id (FK lifecycle_actions),
>   outcome_classification ENUM,
>   resolution_state ENUM
> ```

### From Section 15 — 22 action types (drives the lifecycle_actions enum extension)

The 22 action types listed verbatim in master Section 15 table. Build session reads that table to enumerate the CHECK constraint extension. Existing 8 in current schema (`20260329_create_lifecycle_tables.sql`):

```
'kill_ad', 'kill_adset', 'promote_winner',
'test_new_angle', 'test_new_audience',
'scale_budget', 'reduce_budget', 'refresh_creative'
```

The 22 v5 types from Section 15 (column 1 of action-type table, plus `detected_user_action`):

```
creative_rotation, creative_kill, add_creative_to_existing_adset,
audience_edit, budget_change_under_20pct, budget_change_over_20pct,
offer_change, lp_change, link_landing_page_change,
pause_campaign, unpause_campaign, optimization_event_change,
placement_edit, bid_strategy_change, schedule_change,
geo_edit, age_or_gender_edit, product_swap, pixel_reconnect,
regenerate_plan, remove_winning_ad, detected_user_action
```

> **Plus `detected_user_action` flag** for unrecognized changes detected via Meta sync.

Decision for Phase A: extend the `CHECK (action_type IN (...))` to be the **union** of the existing 8 + the 22 v5 types (30 distinct values total — assume zero overlap unless review proves otherwise). Existing 8 stay valid so existing rows survive.

### From Section 26 — schema anti-patterns (verbatim, binding)

> - **Don't drop columns in v5 migrations.** `branding.learning_signals` is deprecated but stays for v5; removed in v5.1.
> - **Don't change existing column types.** Additive only.
> - **Don't add `NOT NULL` without DEFAULT for existing-table column additions.** Production safety even though no users yet.
> - **Don't add unique constraints on existing tables without verifying current data satisfies them.**
> - **Don't write migrations without `IF NOT EXISTS` / `IF EXISTS` clauses.** Idempotent migrations only.

### From Section 26 — architectural anti-patterns (verbatim, binding)

> - **Don't create new tables when columns suffice.** v5 adds exactly 2 new tables, both explicitly listed in Section 19: `pixel_health_snapshots` (genuinely new concern — weekly EMQ + CAPI snapshots) and `folklore_validation_log` (append-only validation tracking, must not mix with operational queues). Beyond those two, new tables are anti-pattern; everything else extends existing tables. If a build session feels the need for a third new table, stop and confirm with user.

---

## 2. Files to extend

**None.** Phase A is SQL-only. No JS, JSX, or playbook code is modified.

If during build a JS read path appears to break because of a column addition, **stop and ask** — that means a default/nullable assumption in the spec is wrong, not that code edits belong in Phase A.

---

## 3. Files to create

All new files live in `supabase/migrations/`. Build session may bundle these into one migration file or split them; recommended split (logical, reviewable, ~5-10 small commits per master doc Section 22 build hygiene):

| Path | Purpose |
|---|---|
| `supabase/migrations/20260429_v5_campaign_plans_columns.sql` | Add 5 promoted-from-JSONB columns to `campaign_plans` |
| `supabase/migrations/20260429_v5_lifecycle_actions_extensions.sql` | Extend action_type CHECK to 30 values; add 3 new columns |
| `supabase/migrations/20260429_v5_diagnosis_results_status.sql` | Extend status CHECK with 4 new values |
| `supabase/migrations/20260429_v5_platform_benchmarks_funnel_rates.sql` | Add audience_role, margin_tier, 6 funnel-stage rate columns |
| `supabase/migrations/20260429_v5_campaign_health_scores_append_only.sql` | Drop UNIQUE, add date + change_from_previous + new index |
| `supabase/migrations/20260429_v5_plan_checkpoints_extensions.sql` | Add anchored_to_action_id FK, supersedes, projected_state, status |
| `supabase/migrations/20260429_v5_metrics_video_outbound.sql` | Add 8 columns to `campaign_metrics_daily` and 8 to `campaign_funnel_daily` |
| `supabase/migrations/20260429_v5_create_pixel_health_snapshots.sql` | New table `pixel_health_snapshots` with RLS |
| `supabase/migrations/20260429_v5_create_folklore_validation_log.sql` | New append-only table `folklore_validation_log` with RLS |

(If build session prefers one bundled `20260429_v5_substrate.sql` for atomicity, that is also acceptable. The split above is for readability and per-commit reviewability, not a hard requirement.)

**RLS pattern:** every new table follows the existing pattern in `20260329_create_lifecycle_tables.sql` and `20260327_create_diagnosis_results.sql` — enable RLS, four user-scoped policies (select/insert/update/delete on `auth.uid() = user_id`), plus service-role insert/update policies.

---

## 4. Files to deprecate

**None deleted in Phase A.** Per Section 26, no column drops, no table drops in v5.

Deprecation markers (no schema action this phase, just documented intent):

- `branding.learning_signals` — column stays. Removal scheduled for v5.1. Phase E will switch reads to compute from `product_learnings` aggregate. Phase A leaves it untouched.
- `branding.calibrated_metrics` — column stays. The L2 filter rule (brand-driven metrics only — CTR/CPM, never CVR/ATC/Purchase) is **enforced in code in Phase E**, not via schema. Phase A leaves it untouched.
- v4 plan_data fields inside `campaign_plans.plan_data` JSONB — keep as-is. v5 fields are additive.

---

## 5. Schema migrations needed (column names and types)

Below is the full DDL surface. All use `IF NOT EXISTS` / `IF EXISTS` for idempotency. Column types specified explicitly; defaults specified where existing-table additions require them.

### 5.1 `campaign_plans` — add 5 promoted columns

```sql
ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS playbook_versions JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS funnel_taxonomy_id TEXT,
  ADD COLUMN IF NOT EXISTS source_industry TEXT,
  ADD COLUMN IF NOT EXISTS source_sub_niche TEXT,
  ADD COLUMN IF NOT EXISTS source_business_model TEXT;
```

All nullable. No backfill in Phase A — Phase B writes these on plan creation; existing v4 plans stay null.

### 5.2 `lifecycle_actions` — extend CHECK + 3 new columns

The existing CHECK constraint must be replaced (Postgres does not allow ADD VALUE on TEXT CHECK; only on native ENUM types). Strategy:

```sql
-- Drop and recreate the CHECK to admit all 30 action types
ALTER TABLE lifecycle_actions
  DROP CONSTRAINT IF EXISTS lifecycle_actions_action_type_check;

ALTER TABLE lifecycle_actions
  ADD CONSTRAINT lifecycle_actions_action_type_check CHECK (action_type IN (
    -- Existing 8 (preserved for backward compat)
    'kill_ad', 'kill_adset', 'promote_winner',
    'test_new_angle', 'test_new_audience',
    'scale_budget', 'reduce_budget', 'refresh_creative',
    -- v5: 22 from master Section 15 + detected_user_action
    'creative_rotation', 'creative_kill', 'add_creative_to_existing_adset',
    'audience_edit', 'budget_change_under_20pct', 'budget_change_over_20pct',
    'offer_change', 'lp_change', 'link_landing_page_change',
    'pause_campaign', 'unpause_campaign', 'optimization_event_change',
    'placement_edit', 'bid_strategy_change', 'schedule_change',
    'geo_edit', 'age_or_gender_edit', 'product_swap', 'pixel_reconnect',
    'regenerate_plan', 'remove_winning_ad', 'detected_user_action'
  ));

ALTER TABLE lifecycle_actions
  ADD COLUMN IF NOT EXISTS re_evaluation_schedule JSONB,
  ADD COLUMN IF NOT EXISTS suppression_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS meta_learning_impact TEXT;
```

**Pre-flight check before running:** `SELECT DISTINCT action_type FROM lifecycle_actions;` must be a subset of the new CHECK list. If a row exists with an unknown value, stop and ask.

### 5.3 `diagnosis_results` — extend status CHECK

```sql
ALTER TABLE diagnosis_results
  DROP CONSTRAINT IF EXISTS diagnosis_results_status_check;

ALTER TABLE diagnosis_results
  ADD CONSTRAINT diagnosis_results_status_check CHECK (status IN (
    -- Existing
    'pending', 'approved', 'dismissed', 'expired',
    -- v5
    'auto_resolved', 'auto_resolved_after_action',
    'auto_resolved_with_new_reasoning', 'regressed'
  ));
```

**Pre-flight check:** `SELECT DISTINCT status FROM diagnosis_results;` must be a subset.

### 5.4 `platform_benchmarks` — funnel-stage rates + 2 dimensions

```sql
ALTER TABLE platform_benchmarks
  ADD COLUMN IF NOT EXISTS audience_role TEXT,
  ADD COLUMN IF NOT EXISTS margin_tier TEXT,
  ADD COLUMN IF NOT EXISTS median_lpv_rate_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_lpv_rate_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_lpv_rate_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS median_atc_per_lpv_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_atc_per_lpv_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_atc_per_lpv_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS median_purchase_per_atc_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_purchase_per_atc_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_purchase_per_atc_pct    NUMERIC(5,2);

-- Soft validation via comments (avoids breaking existing rows that have NULL)
COMMENT ON COLUMN platform_benchmarks.audience_role IS 'prospecting | retention | all (NULL = legacy row, treat as ''all'')';
COMMENT ON COLUMN platform_benchmarks.margin_tier  IS 'HIGH (>=50%) | MID (25-50%) | LOW (<25%) | NULL = unspecified';
```

No CHECK constraint on `audience_role`/`margin_tier` in Phase A — existing rows have NULL and adding a CHECK without default would block. Phase E (waterfall) writes into them; CHECK constraint can be added in v5.1 once data is clean.

### 5.5 `campaign_health_scores` — convert to append-only with date

This is the most invasive change. Must run in this order:

```sql
-- 1. Add date column nullable first to avoid blocking existing rows
ALTER TABLE campaign_health_scores
  ADD COLUMN IF NOT EXISTS date DATE,
  ADD COLUMN IF NOT EXISTS change_from_previous JSONB;

-- 2. Backfill existing rows with the date portion of computed_at
UPDATE campaign_health_scores
   SET date = (computed_at AT TIME ZONE 'UTC')::date
 WHERE date IS NULL;

-- 3. Now enforce NOT NULL
ALTER TABLE campaign_health_scores
  ALTER COLUMN date SET NOT NULL;

-- 4. Drop the UNIQUE(user_id, campaign_id) constraint so we can have one row per day
ALTER TABLE campaign_health_scores
  DROP CONSTRAINT IF EXISTS campaign_health_scores_user_id_campaign_id_key;

-- 5. Add the new index per Section 19
CREATE INDEX IF NOT EXISTS idx_chs_user_campaign_computed
  ON campaign_health_scores(user_id, campaign_id, computed_at DESC);
```

**Note on constraint name:** `campaign_health_scores_user_id_campaign_id_key` is the Postgres-default name for `UNIQUE(user_id, campaign_id)`. Build session must verify with `\d campaign_health_scores` in psql before running, and adjust the DROP if the actual constraint name differs.

### 5.6 `plan_checkpoints` — anchoring, supersession, projected state, status

```sql
ALTER TABLE plan_checkpoints
  ADD COLUMN IF NOT EXISTS anchored_to_action_id UUID REFERENCES lifecycle_actions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supersedes TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS projected_state JSONB;

-- status column already exists (TEXT, default 'pending'). Replace with v5 enum values via CHECK.
ALTER TABLE plan_checkpoints
  DROP CONSTRAINT IF EXISTS plan_checkpoints_status_check;

ALTER TABLE plan_checkpoints
  ADD CONSTRAINT plan_checkpoints_status_check CHECK (status IN (
    -- Legacy values keep working
    'pending',
    -- v5
    'scheduled', 'completed', 'superseded', 'cancelled'
  ));

CREATE INDEX IF NOT EXISTS idx_plan_checkpoints_anchored_action
  ON plan_checkpoints(anchored_to_action_id) WHERE anchored_to_action_id IS NOT NULL;
```

**Pre-flight check:** `SELECT DISTINCT status FROM plan_checkpoints;` to ensure existing values fit the new CHECK. If only `'pending'` exists today, no migration of values needed.

### 5.7 `campaign_metrics_daily` and `campaign_funnel_daily` — 8 video/outbound columns each

```sql
ALTER TABLE campaign_metrics_daily
  ADD COLUMN IF NOT EXISTS video_3_sec_watched     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_thruplay_watched  INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p25_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p50_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p75_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p95_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS outbound_clicks         INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_outbound_clicks  INTEGER DEFAULT 0;

ALTER TABLE campaign_funnel_daily
  ADD COLUMN IF NOT EXISTS video_3_sec_watched     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_thruplay_watched  INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p25_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p50_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p75_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p95_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS outbound_clicks         INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_outbound_clicks  INTEGER DEFAULT 0;
```

Defaults are `0` (not NULL) so existing aggregator code that does numeric math on these columns post-Phase D doesn't need null-coalescing. Static creatives will keep `0` for video columns; that's the correct semantic.

### 5.8 New table — `pixel_health_snapshots`

```sql
CREATE TABLE IF NOT EXISTS pixel_health_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pixel_id TEXT NOT NULL,
  snapshot_date DATE NOT NULL,
  emq_scores JSONB DEFAULT '{}'::jsonb,
  capi_coverage JSONB DEFAULT '{}'::jsonb,
  last_fired_per_event JSONB DEFAULT '{}'::jsonb,
  computed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, pixel_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_phs_user_pixel_date
  ON pixel_health_snapshots(user_id, pixel_id, snapshot_date DESC);

ALTER TABLE pixel_health_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own pixel health"   ON pixel_health_snapshots FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own pixel health" ON pixel_health_snapshots FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own pixel health" ON pixel_health_snapshots FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own pixel health" ON pixel_health_snapshots FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert pixel health"   ON pixel_health_snapshots FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update pixel health"   ON pixel_health_snapshots FOR UPDATE USING (true);
```

### 5.9 New table — `folklore_validation_log` (append-only)

```sql
CREATE TABLE IF NOT EXISTS folklore_validation_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id TEXT NOT NULL,
  plan_id UUID REFERENCES campaign_plans(id) ON DELETE SET NULL,
  campaign_id TEXT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  fired_at TIMESTAMPTZ NOT NULL,
  observed_value NUMERIC,
  threshold NUMERIC,
  deviation_pct NUMERIC,

  pre_state      JSONB DEFAULT '{}'::jsonb,
  post_state_5d  JSONB,
  post_state_7d  JSONB,
  post_state_14d JSONB,

  user_action_id UUID REFERENCES lifecycle_actions(id) ON DELETE SET NULL,

  outcome_classification TEXT CHECK (
    outcome_classification IS NULL OR outcome_classification IN
      ('rule_was_right', 'rule_was_wrong', 'ambiguous')
  ),
  resolution_state TEXT CHECK (
    resolution_state IS NULL OR resolution_state IN
      ('open', 'measured', 'inconclusive')
  ),

  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fvl_rule_fired
  ON folklore_validation_log(rule_id, fired_at DESC);
CREATE INDEX IF NOT EXISTS idx_fvl_user_fired
  ON folklore_validation_log(user_id, fired_at DESC);

ALTER TABLE folklore_validation_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own folklore log"  ON folklore_validation_log FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Service can insert folklore log"  ON folklore_validation_log FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update folklore log"  ON folklore_validation_log FOR UPDATE USING (true);
-- Append-only intent: no user-level INSERT/UPDATE/DELETE policy. Cron writes via service role.
```

The enum-style values (`outcome_classification`, `resolution_state`) are TEXT + CHECK rather than native PG enums, matching the codebase's existing convention (see `composite_health` in `campaign_health_scores`, `status` in `lifecycle_actions`).

---

## 6. Test surface

Phase A is DDL — the test surface is migration safety, not unit tests for new logic.

**Required pre-flight queries (build session runs before applying migrations):**

```sql
-- Existing data must be subset of new CHECKs
SELECT DISTINCT action_type FROM lifecycle_actions;
SELECT DISTINCT status      FROM diagnosis_results;
SELECT DISTINCT status      FROM plan_checkpoints;

-- Confirm UNIQUE constraint name on campaign_health_scores
\d campaign_health_scores
```

**Required post-migration smoke tests (build session runs after applying):**

1. `npm run lint` — passes (sanity, no source changed but confirm baseline).
2. `npm test` — full vitest run passes. The existing tests under `src/lib/ads/business/__tests__/` exercise plan code that reads from the touched tables (via mocks); they must still pass.
3. Manual smoke read against each touched table to confirm row reads return expected shape:
   - `SELECT id, plan_data, playbook_versions FROM campaign_plans LIMIT 1;`
   - `SELECT id, action_type, re_evaluation_schedule FROM lifecycle_actions LIMIT 1;`
   - `SELECT id, status FROM diagnosis_results LIMIT 1;`
   - `SELECT id, audience_role, median_lpv_rate_pct FROM platform_benchmarks LIMIT 1;`
   - `SELECT id, date, change_from_previous FROM campaign_health_scores LIMIT 1;`
   - `SELECT id, anchored_to_action_id, projected_state, status FROM plan_checkpoints LIMIT 1;`
   - `SELECT id, video_3_sec_watched, outbound_clicks FROM campaign_metrics_daily LIMIT 1;`
   - `SELECT id, video_3_sec_watched, outbound_clicks FROM campaign_funnel_daily LIMIT 1;`
   - `SELECT * FROM pixel_health_snapshots LIMIT 1;` (returns 0 rows; structure exists)
   - `SELECT * FROM folklore_validation_log LIMIT 1;` (returns 0 rows; structure exists)
4. Idempotency: re-run each migration file. Must succeed without error.

**Not in Phase A test surface:**
- No new vitest files created. Phase A doesn't introduce new business logic to test.
- No analyzer tests, no waterfall tests, no plan-shape tests — those land in Phases B/E/F.

---

## 7. Explicit non-goals

The following are **out of scope** for Phase A. Build session must not do these even if tempting:

1. **Any business logic changes.** No edits to `prefillPlanFields.js`, `planDataSchema.js`, `resolveBenchmarks.js`, `evaluateCheckpoints.js`, etc.
2. **Backfilling new columns from existing data**, except the one targeted backfill of `campaign_health_scores.date` from `computed_at` (required for NOT NULL). No backfill of `playbook_versions`, `funnel_taxonomy_id`, `audience_role`, etc.
3. **Branding column changes.** `branding.learning_signals` and `branding.calibrated_metrics` are untouched in Phase A. Removal of `learning_signals` is v5.1. The L2 filter rule lives in code (Phase E).
4. **Adding CHECK constraints to `audience_role` or `margin_tier`.** Existing rows have NULL; constraint added in v5.1 once Phase E backfills clean values.
5. **Plan_data JSONB v5 fields.** Inside the `campaign_plans.plan_data` JSONB, no shape change yet. JSONB is schemaless from PG's view; the Zod schema update is Phase B.
6. **New context providers, hooks, or UI files.** Phase A is SQL only.
7. **Updating existing migrations.** Never edit a shipped migration. Add new migration files only.
8. **Native Postgres ENUM types.** The codebase uses `TEXT + CHECK` consistently. Don't introduce native ENUMs in Phase A.
9. **Removing v4 plan fields.** v4 stays for backward compat per Section 3.
10. **Cron jobs or service code for `pixel_health_snapshots` writes.** Table exists in Phase A; weekly populator is Phase D.
11. **Validation log writers.** Table exists in Phase A; populator is Phase F.
12. **Any push to remote.** Local-only commits per build prompt template.

---

## 8. Deliverable checklist (founder verifies against this)

The build session is done when **every** box below is checkable.

### Migrations applied successfully
- [ ] All 9 (or 1 bundled) migration files exist in `supabase/migrations/`.
- [ ] All migrations run cleanly against the dev database (Supabase CLI or psql).
- [ ] Re-running any migration produces no error (idempotency proven).

### `campaign_plans`
- [ ] Column `playbook_versions` (JSONB, default `{}`) exists.
- [ ] Columns `funnel_taxonomy_id`, `source_industry`, `source_sub_niche`, `source_business_model` (TEXT, nullable) exist.
- [ ] Existing rows survive (random sample SELECT returns expected v4 plan_data shape).

### `lifecycle_actions`
- [ ] CHECK constraint accepts all 30 action types (8 legacy + 22 v5).
- [ ] Inserting a row with `action_type='creative_rotation'` succeeds.
- [ ] Inserting a row with `action_type='unknown'` fails the CHECK.
- [ ] Columns `re_evaluation_schedule` (JSONB), `suppression_until` (TIMESTAMPTZ), `meta_learning_impact` (TEXT) exist.

### `diagnosis_results`
- [ ] CHECK constraint accepts `auto_resolved`, `auto_resolved_after_action`, `auto_resolved_with_new_reasoning`, `regressed`.
- [ ] Existing `pending`/`approved`/`dismissed`/`expired` rows still valid.

### `platform_benchmarks`
- [ ] Columns `audience_role` (TEXT), `margin_tier` (TEXT) exist, nullable.
- [ ] Six funnel-rate columns exist: `median_lpv_rate_pct`, `p25_lpv_rate_pct`, `p75_lpv_rate_pct`, `median_atc_per_lpv_pct`, `p25_atc_per_lpv_pct`, `p75_atc_per_lpv_pct`, `median_purchase_per_atc_pct`, `p25_purchase_per_atc_pct`, `p75_purchase_per_atc_pct` (NUMERIC(5,2), nullable).

### `campaign_health_scores`
- [ ] `UNIQUE(user_id, campaign_id)` constraint dropped.
- [ ] Column `date` (DATE NOT NULL) exists; existing rows backfilled from `computed_at`.
- [ ] Column `change_from_previous` (JSONB, nullable) exists.
- [ ] Index `(user_id, campaign_id, computed_at DESC)` exists.
- [ ] Inserting two rows with same `(user_id, campaign_id)` but different `date` succeeds.

### `plan_checkpoints`
- [ ] Column `anchored_to_action_id` (UUID FK to `lifecycle_actions`, ON DELETE SET NULL) exists.
- [ ] Column `supersedes` (TEXT[], default empty array) exists.
- [ ] Column `projected_state` (JSONB, nullable) exists.
- [ ] Status CHECK accepts `scheduled`, `completed`, `superseded`, `cancelled` (legacy `pending` still valid).

### `campaign_metrics_daily` and `campaign_funnel_daily`
- [ ] All 8 columns (`video_3_sec_watched`, `video_thruplay_watched`, `video_p25/p50/p75/p95_watched`, `outbound_clicks`, `unique_outbound_clicks`) exist on **both** tables (INTEGER, default 0).

### `pixel_health_snapshots`
- [ ] Table exists with all 8 columns per Section 18.
- [ ] `UNIQUE(user_id, pixel_id, snapshot_date)` enforced.
- [ ] RLS enabled with user + service policies.
- [ ] Index `(user_id, pixel_id, snapshot_date DESC)` exists.

### `folklore_validation_log`
- [ ] Table exists with all columns per Section 21 schema box.
- [ ] FK to `campaign_plans` (ON DELETE SET NULL) and `lifecycle_actions` (ON DELETE SET NULL) work.
- [ ] CHECK on `outcome_classification` and `resolution_state` enforced (NULL allowed).
- [ ] RLS enabled with append-only policy pattern (user SELECT only; service INSERT/UPDATE).

### Code & process
- [ ] Zero changes to any `.js`, `.jsx`, `.ts`, `.tsx`, `.json` outside `supabase/migrations/`.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes (existing suite, untouched).
- [ ] Commits are small (5-10 commits per build hygiene rule), each migration file committable independently, with clear messages.
- [ ] Master doc Change Log appended with one line for Phase A landing.
- [ ] Nothing pushed to remote.

---

## 9. Risk callouts (from master Section 24)

Phase A is the lowest-risk phase architecturally — it's pure DDL. But these specific risks from Section 24 apply:

### Risk #6 — Static creative funnel handling

> *"Taxonomy is dynamic-length (5 vs 6 stages). UI rendering, analyzer aggregation, plan storage all need to handle the variable shape."*

**Phase A relevance:** The 8 video columns we add to `campaign_metrics_daily` and `campaign_funnel_daily` will hold `0` for static creatives. That's correct (default 0, not NULL) — but the build session must not be tempted to add a CHECK that requires non-zero video metrics, or to add a `creative_type` column without it being in the spec. Resist the urge to add scaffolding the spec doesn't ask for.

### Risk #8 — Meta API field availability variance

> *"Some fields (video_thruplay) may have different shapes across Meta's API versions. Sync code needs defensive handling."*

**Phase A relevance:** The columns are fine — INTEGER NOT NULL DEFAULT 0 is shape-tolerant. The defensive handling lives in the **sync code (Phase D)**, not the schema. Phase A must not add complex types or JSON for Meta-shape ambiguity; the design is simple integers and Phase D normalizes.

### Risk #5 — EMQ-aware band computation (sub-risk for Phase A schema)

> *"When EMQ for Purchase event drops below threshold, downstream stages become `unmeasured`. Band sourcing must honor this dynamically per campaign tick."*

**Phase A relevance:** `pixel_health_snapshots.emq_scores` is JSONB, schemaless. That's the right call (EMQ shape may evolve), but the build session must resist adding TYPE-validated columns for individual EMQ scores. JSONB stays.

### Cross-phase risk — Lifecycle action enum drift

The 22 v5 action types in master Section 15 are the v1 lock. If during build session Phase A discovers the table is wrong (typo, extra item missed), **stop and update the master doc Change Log first**, then derive the migration. Don't silently change the list in the migration — that creates law/case drift.

---

## 10. Build hygiene reminders (from master Section 22 + 26)

The build session must:

- Open with the pre-flight verification step (per `BLOT-V5-PHASE-PROMPTS.md` build template).
- Use `IF NOT EXISTS` / `IF EXISTS` on every DDL statement.
- Never edit existing migration files — only add new ones.
- Never drop a column.
- Never change a column type.
- Never add `NOT NULL` to an existing-table column without a DEFAULT (one exception: `campaign_health_scores.date` after explicit backfill, which the spec allows).
- Make 5-10 small commits, not one giant commit.
- Stop and confirm if any pre-flight CHECK query reveals existing data that would fail the new constraints.
- Stop and confirm if it feels like a third new table is needed.
- After the build, append a Change Log entry to `BLOT-V5-ARCHITECTURE.md` describing the Phase A landing date and any deviations.
- Not push to remote.

---

## End of Phase A spec.
