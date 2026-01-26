# Blot Database Schema

Supabase PostgreSQL database schema for Blot.

---

## Tables

### `waitlist`
Email waitlist signups from landing page.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| email | text | User email (unique) |
| created_at | timestamptz | Signup timestamp |

---

### `business_profiles`
One per user - stores business context.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users (unique) |
| business_name | text | Company/brand name |
| industry | text | Business industry |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

---

### `branding`
Brand kit data - colors, typography, voice.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| business_id | uuid | FK to business_profiles |
| brand_colors | jsonb | Array of hex colors |
| typography_styles | jsonb | `[mode, ...values]` format |
| brand_voice | jsonb | Array of voice attributes |
| created_at | timestamptz | Created timestamp |
| updated_at | timestamptz | Last updated |

**Typography Format:**
```json
// Stored as: ["fonts", "Inter", "Roboto"]
// or: ["styles", "Bold Headlines", "Clean Body"]
// Client receives: { mode: "fonts", values: ["Inter", "Roboto"] }
```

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
| scopes | jsonb | Granted permissions |
| ad_account_id | text | Platform ad account ID (e.g., Meta: act_xxxxx) |
| connected_at | timestamptz | Initial connection time |
| disconnected_at | timestamptz | When disconnected (soft delete) |
| is_active | boolean | Active status |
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

### `brand_assets`
Synced assets from integrations.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| source | text | Source platform (e.g., "figma") |
| source_id | text | External asset ID |
| asset_type | text | Type (color, font, style, etc.) |
| name | text | Asset name |
| value | jsonb | Asset data |
| synced_at | timestamptz | Last sync time |
| created_at | timestamptz | Created timestamp |

---

### `conversations`
Chat conversation threads.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| title | text | Conversation title (auto-generated) |
| total_tokens | integer | Token usage counter |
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
| metadata | jsonb | Mentions, attachments, etc. |
| tokens_prompt | integer | Prompt tokens used |
| tokens_completion | integer | Completion tokens used |
| tokens_total | integer | Total tokens used |
| created_at | timestamptz | Created timestamp |

---

### `assets`
User-uploaded assets for @ mentions.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| file_name | text | Original filename |
| file_type | text | Category (image, document, etc.) |
| mime_type | text | MIME type |
| storage_path | text | Supabase storage path |
| size_bytes | integer | File size |
| created_at | timestamptz | Upload timestamp |

---

## Outreach Tables (Exa Integration)

### `lead_searches`
Tracks Exa webset searches for lead generation.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| webset_id | text | Exa webset ID |
| query | text | Natural language search query |
| name | text | User-friendly name (auto-generated or edited) |
| status | text | pending, running, completed, failed |
| exa_status | text | Exa API status (running, idle, etc.) |
| result_count | integer | Number of leads found |
| enrichment_ids | jsonb | Enrichment config with stable IDs |
| enrichment_config | jsonb | Legacy enrichment config (deprecated) |
| created_at | timestamptz | Created timestamp |
| completed_at | timestamptz | When search completed |

**Enrichment IDs Format:**
```json
[
  { "id": "enr_abc123", "description": "Primary contact email", "format": "email" },
  { "id": "enr_def456", "description": "LinkedIn page", "format": "url" },
  { "id": "enr_ghi789", "description": "What they do", "format": "text" }
]
```

---

### `leads`
Individual lead records from Exa searches.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| user_id | uuid | FK to auth.users |
| search_id | uuid | FK to lead_searches |
| exa_item_id | text | Exa item ID |
| url | text | Lead website URL |
| title | text | Company/Lead name |
| enrichments | jsonb | Enrichment results keyed by ID |
| verified | boolean | Exa verification status |
| created_at | timestamptz | Created timestamp |

**Enrichments Format:**
```json
{
  "enr_abc123": { "result": ["john@company.com"], "status": "success" },
  "enr_def456": { "result": ["https://linkedin.com/company/..."], "status": "success" },
  "enr_ghi789": { "result": ["AI-powered marketing platform"], "status": "success" }
}
```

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
    ├── business_profiles (1:1)
    │       │
    │       └── branding (1:1)
    │
    ├── user_integrations (1:N)
    │
    ├── brand_assets (1:N)
    │
    ├── assets (1:N)
    │
    ├── conversations (1:N)
    │       │
    │       └── chat_messages (1:N)
    │
    └── lead_searches (1:N)
            │
            └── leads (1:N)
```

---

## Notes

- All timestamps use `timestamptz` (timezone-aware)
- UUIDs are auto-generated with `gen_random_uuid()`
- `created_at` defaults to `now()`
- Soft deletes use `is_active = false` or `disconnected_at`
- Leads enrichments are keyed by Exa enrichment ID for stable lookups
