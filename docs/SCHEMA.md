# Blot Database Schema

Supabase PostgreSQL database schema for Blot. Last synced from production: 2026-02-26.

---

## Core Tables

### `user_profiles`
User profile and subscription/trial state.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users (unique) |
| f_name | text | First name |
| l_name | text | Last name |
| full_name | text | Full display name |
| email | text | User email |
| trial_plan | text | Trial selected: free_trial_week or free_trial_2mo |
| trial_started_at | timestamptz | When trial period started |
| trial_ends_at | timestamptz | When trial auto-converts to paid |
| stripe_customer_id | text | Stripe customer ID (cus_...) |
| stripe_subscription_id | text | Active Stripe subscription ID (sub_...) |
| subscription_status | text | Lifecycle: free, trialing, active, past_due, canceled (default: free) |
| subscription_plan | text | Plan ID: free_trial_week, free_trial_2mo, starter, pro (default: free_trial_week) |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `business_profiles`
One per user - stores business context.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users (unique) |
| business_name | varchar | Company/brand name |
| industry | varchar | Business industry |
| target_audience | text | Target audience description |
| business_description | text | Business description |
| source_url | text | Website URL used for scraping |
| last_scraped_at | timestamptz | Last website scrape time |
| business_type | text | Type of business |
| industry_category | text | Industry category |
| has_product_images | boolean | Whether product images exist |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `branding`
Brand kit data - colors, typography, voice, visual identity.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| business_id | uuid | FK to business_profiles |
| brand_colors | jsonb | Array of {role, hex} objects (Primary, Secondary, Tertiary, Accent1, Accent2) |
| typography_styles | text[] | Array of typography style descriptors |
| brand_voice | text[] | Array of brand voice descriptors (max 5) |
| visual_style_tags | text[] | Visual style tag descriptors |
| tagline | text | Brand tagline |
| value_props | jsonb | Value propositions |
| words_to_avoid | text[] | Words to avoid in copy |
| photography_style | text | Photography style description |
| tone_descriptors | jsonb | Tone descriptor data |
| visual_profile | jsonb | Visual profile data |
| ad_guidance | jsonb | Ad creative guidance |
| scraped_pages | text[] | URLs of scraped pages |
| homepage_screenshot_url | text | Screenshot of homepage |
| key_materials | jsonb | Key brand materials |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `subscriptions`
Stripe subscription records.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| stripe_subscription_id | text | Stripe subscription ID |
| stripe_customer_id | text | Stripe customer ID |
| stripe_price_id | text | Stripe price ID |
| plan_name | text | Plan name |
| status | text | Subscription status (default: active) |
| base_price | numeric | Base price amount |
| current_period_start | timestamptz | Billing period start |
| current_period_end | timestamptz | Billing period end |
| cancel_at_period_end | boolean | Whether canceling at period end |
| canceled_at | timestamptz | Cancellation timestamp |
| metadata | jsonb | Additional data |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `user_integrations`
OAuth tokens and integration state.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| platform | text | Integration name ("meta", "figma", etc.) |
| platform_user_id | text | User ID on platform |
| platform_username | text | Username/handle |
| access_token | text | OAuth token (nullable, cleared on disconnect) |
| refresh_token | text | Refresh token (nullable, cleared on disconnect) |
| token_expires_at | timestamptz | Token expiration |
| scopes | text[] | Granted permissions |
| ad_account_id | text | Platform ad account ID (e.g., Meta: act_xxxxx) |
| connected_at | timestamptz | Initial connection time |
| disconnected_at | timestamptz | When disconnected (soft delete) |
| is_active | boolean | Active status (default: true) |
| metadata | jsonb | Platform-specific data |
| last_synced_at | timestamptz | Last data sync timestamp |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

**Unique:** `(user_id, platform)`

**Metadata Examples:**
```json
// Meta integration
{
  "setup_required": false,
  "ad_accounts": [
    { "id": "act_123", "name": "My Business", "currency": "USD" }
  ]
}
```

---

## Chat Tables

### `conversations`
Chat conversation threads.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| title | text | Conversation title (auto-generated) |
| total_tokens | integer | Token usage counter |
| metadata | jsonb | Conversation metadata |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `chat_messages`
Individual chat messages within conversations.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| conversation_id | uuid | FK to conversations |
| role | text | "user" or "assistant" |
| content | text | Message content |
| metadata | jsonb | Mentions: { assets: [], brand: [], integrations: [] } |
| tokens_prompt | integer | Prompt tokens used |
| tokens_completion | integer | Completion tokens used |
| tokens_total | integer | Total tokens used |
| created_at | timestamptz | Created timestamp |

---

## Asset Tables

### `assets`
User-uploaded assets for @ mentions and ad generation.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| file_name | text | Original filename |
| file_type | text | Category (image, document, etc.) |
| mime_type | text | MIME type |
| storage_path | text | Supabase storage path |
| file_size | bigint | File size in bytes |
| is_logo | boolean | Whether asset is a logo |
| asset_category | text | Asset category |
| source_url | text | Source URL if fetched externally |
| description | text | Asset description |
| resolution_score | integer | Image resolution quality score |
| created_at | timestamptz | Upload timestamp |
| updated_at | timestamptz | Last updated |

---

## Ad Generation Tables

### `generated_ads`
Generated ad creatives and their pipeline data.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| title | text | Ad title |
| original_prompt | text | User's original prompt |
| enhanced_prompt | text | AI-enhanced prompt |
| image_url | text | Generated image URL |
| image_width | integer | Image width |
| image_height | integer | Image height |
| storage_path | text | Supabase storage path |
| status | text | Status: generating, completed, failed (default: generating) |
| fal_request_id | text | fal.ai request ID |
| generation_version | integer | Pipeline version (default: 4) |
| pipeline_data | jsonb | Full pipeline step data |
| quality_scores | jsonb | Quality assessment scores |
| copy_data | jsonb | Ad copy data (headlines, body, CTA) |
| branding_id | uuid | FK to branding |
| platform | text | Target platform (meta, instagram, etc.) |
| format | text | Ad format |
| metadata | jsonb | Additional metadata |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `ad_layers`
Individual layers composing a generated ad.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| ad_id | uuid | FK to generated_ads |
| layer_order | integer | Z-order of layer |
| name | text | Layer name (default: Layer) |
| image_url | text | Layer image URL |
| storage_path | text | Supabase storage path |
| is_visible | boolean | Visibility toggle (default: true) |
| opacity | real | Layer opacity 0-1 (default: 1) |
| transform | jsonb | Position/scale/rotation transform |
| layer_type | text | Type: image, text, etc. (default: image) |
| blur_amount | integer | Blur effect amount |
| shadow_config | jsonb | Drop shadow configuration |
| typography_spec | jsonb | Typography specification for text layers |
| depth_level | integer | Depth ordering (default: 50) |
| bleeds_edge | boolean | Whether layer bleeds to edge |
| metadata | jsonb | Additional layer data |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `ad_generation_steps`
Tracks individual steps in the ad generation pipeline.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| ad_id | uuid | FK to generated_ads |
| step_name | text | Name of the pipeline step |
| step_order | integer | Execution order |
| input_data | jsonb | Step input |
| output_data | jsonb | Step output |
| duration_ms | integer | Step duration in milliseconds |
| status | text | pending, running, completed, failed (default: pending) |
| error_message | text | Error details if failed |
| metadata | jsonb | Additional step data |
| created_at | timestamptz | Created timestamp |
| completed_at | timestamptz | Completion timestamp |

---

## Campaign Tables

### `campaign_drafts`
Campaign draft intake and configuration.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| conversation_id | uuid | FK to conversations |
| status | text | Draft status (default: intake) |
| objective | text | Campaign objective |
| budget_total_cents | integer | Total budget in cents |
| campaign_name | text | Campaign name |
| ad_sets | jsonb | Ad set configurations |
| ads | jsonb | Ad configurations |
| guardrail_results | jsonb | Budget/targeting guardrail checks |
| metadata | jsonb | Additional campaign data |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `creative_experiments`
Creative copy/angle experiments linked to campaign drafts.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| draft_id | uuid | FK to campaign_drafts |
| angle_id | text | Creative angle identifier |
| persona_inferred | text | Inferred target persona |
| hooks | jsonb | Hook copy variants |
| headlines | jsonb | Headline copy variants |
| primary_text | jsonb | Primary text variants |
| ctas | jsonb | Call-to-action variants |
| creative_direction_notes | text | Direction notes |
| brand_tone_score | numeric | Brand tone alignment score |
| status | text | Status (default: proposed) |
| created_at | timestamptz | Created timestamp |

---

## Outreach Tables (Exa Integration)

### `lead_searches`
Tracks Exa searches for lead generation.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| query | text | Natural language search query |
| name | text | User-friendly name (auto-generated or edited) |
| status | text | pending, running, completed, failed (default: pending) |
| result_count | integer | Number of leads found |
| enrichment_config | jsonb | Enrichment configuration |
| metadata | jsonb | Additional search data |
| created_at | timestamptz | Created timestamp |
| completed_at | timestamptz | When search completed |

---

### `leads`
Individual lead records from Exa searches.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| search_id | uuid | FK to lead_searches |
| url | text | Lead website URL |
| title | text | Company/Lead name |
| email | text | Contact email |
| phone | text | Contact phone |
| enrichments | jsonb | Enrichment results keyed by ID |
| verified | boolean | Exa verification status |
| metadata | jsonb | Additional lead data |
| created_at | timestamptz | Created timestamp |

---

## Usage & Billing Tables

### `daily_usage`
Per-user daily aggregated usage.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| date | date | Usage date (default: CURRENT_DATE) |
| token_usage | integer | Tokens used that day |
| request_count | integer | Requests made that day |
| updated_at | timestamptz | Last updated |

---

### `usage_tracking`
Granular event-level usage tracking.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| event_type | text | Type of usage event |
| token_usage | integer | Tokens used |
| source | text | Event source |
| source_metadata | jsonb | Source-specific data |
| billing_period_start | timestamptz | Billing period start |
| billing_period_end | timestamptz | Billing period end |
| subscription_plan | text | Plan at time of event |
| created_at | timestamptz | Created timestamp |

---

## Misc Tables

### `waitlist`
Email waitlist signups from landing page.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| email | text | User email (unique) |
| created_at | timestamptz | Signup timestamp |

---

### `newsletter`
Newsletter email signups.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| email | text | Subscriber email |
| created_at | timestamptz | Signup timestamp |

---

### `feedback`
User-submitted feedback and bug reports.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| type | text | Feedback type (bug, feature, etc.) |
| message | text | Feedback message |
| steps_to_reproduce | text | Repro steps (for bugs) |
| page_url | text | Page where feedback was given |
| user_agent | text | Browser user agent |
| viewport | text | Viewport dimensions |
| console_logs | jsonb | Browser console logs |
| metadata | jsonb | Additional data |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

## Row Level Security (RLS)

All tables have RLS enabled. Users can only access their own data:

```sql
-- Example policy pattern
CREATE POLICY "Users can view own data"
ON table_name FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own data"
ON table_name FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own data"
ON table_name FOR UPDATE
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own data"
ON table_name FOR DELETE
USING (auth.uid() = user_id);
```

---

## Relationships

```
auth.users
    │
    ├── user_profiles (1:1)
    │
    ├── business_profiles (1:1)
    │       │
    │       └── branding (1:1)
    │
    ├── user_integrations (1:N)
    │
    ├── assets (1:N)
    │
    ├── conversations (1:N)
    │       │
    │       ├── chat_messages (1:N)
    │       │
    │       └── campaign_drafts (1:N)
    │               │
    │               └── creative_experiments (1:N)
    │
    ├── generated_ads (1:N)
    │       │
    │       ├── ad_layers (1:N)
    │       │
    │       └── ad_generation_steps (1:N)
    │
    ├── lead_searches (1:N)
    │       │
    │       └── leads (1:N)
    │
    ├── subscriptions (1:N)
    │
    ├── daily_usage (1:N)
    │
    ├── usage_tracking (1:N)
    │
    └── feedback (1:N)
```

---

## Notes

- All timestamps use `timestamptz` (timezone-aware)
- UUIDs are auto-generated with `gen_random_uuid()`
- `created_at` defaults to `now()`
- Soft deletes use `is_active = false` or `disconnected_at`
- `brand_assets` table was previously documented but does not exist in the DB
- `branding.typography_styles` and `branding.brand_voice` are `text[]` arrays, not jsonb
- `user_integrations.scopes` is `text[]`, not jsonb
- `assets.file_size` is `bigint`, not integer
