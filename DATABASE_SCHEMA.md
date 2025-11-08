# Lumi Database Schema

## Onboarding & Business Tables

### Entity Relationship Diagram

```
┌─────────────────┐
│   auth.users    │
│  (Supabase)     │
└────────┬────────┘
         │
         │ 1:1
         ▼
┌─────────────────────────┐
│   user_profiles         │
├─────────────────────────┤
│ id (PK)                 │
│ user_id (FK → users)    │
│ full_name               │
│ f_name                  │
│ l_name                  │
│ email                   │
│ picture                 │ ← Profile pic from OAuth
│ onboarding_completed    │ ← Onboarding tracking
│ onboarding_completed_at │
│ onboarding_state (JSON) │ ← Conversation state
│ created_at              │
│ updated_at              │
└─────────────────────────┘
         │
         │ 1:1
         ▼
┌─────────────────────────┐
│  business_profiles      │
├─────────────────────────┤
│ id (PK)                 │
│ user_id (FK → users)    │ ← Unique constraint
│ business_name           │
│ business_description    │
│ business_location       │
│ created_at              │
│ updated_at              │
└────────┬────────────────┘
         │
         │ 1:1
         ▼
┌─────────────────────────┐
│      branding           │
├─────────────────────────┤
│ id (PK)                 │
│ business_id (FK)        │ ← Unique constraint
│ brand_colors            │
│ target_demographics     │
│ target_locations        │
│ value_proposition       │
│ created_at              │
│ updated_at              │
└─────────────────────────┘
```

## Data Flow

### User Creation (OAuth Sign-up)
1. User signs up via OAuth (Google, GitHub, etc.)
2. `auth.users` entry created by Supabase Auth
3. `user_profiles` entry created in callback with:
   - full_name, f_name, l_name
   - email
   - picture (from OAuth provider)

### Onboarding Flow
1. User visits `/onboarding`
2. AI chat collects business info
3. `business_profiles` entry created/updated with:
   - business_name, business_description, business_location
4. AI chat collects brand info
5. `branding` entry created with:
   - brand_colors, target_demographics, value_proposition
   - Linked to business_profiles via business_id
6. `user_profiles` updated with:
   - onboarding_completed = true
   - onboarding_completed_at = timestamp
7. `onboarding_state` saved to `user_profiles` after each message (for resuming conversations)

### Data Access Patterns

#### Get Complete User Profile
```javascript
// Fetch user with business and branding
const { data } = await supabase
  .from("user_profiles")
  .select(`
    *,
    business_profiles (
      *,
      branding (*)
    )
  `)
  .eq("user_id", userId)
  .single();
```

#### Get Business with Branding
```javascript
const { data } = await supabase
  .from("business_profiles")
  .select(`
    *,
    branding (*)
  `)
  .eq("user_id", userId)
  .single();
```

#### Check Onboarding Status
```javascript
const { data } = await supabase
  .from("business_profiles")
  .select("onboarding_completed")
  .eq("user_id", userId)
  .single();
```

## Security (Row Level Security)

All tables have RLS enabled with policies:

### `user_profiles`
- Users can only view/update their own profile

### `business_profiles`
- Users can view/insert/update/delete their own business profiles
- Enforced via `user_id = auth.uid()`

### `branding`
- Users can access branding for businesses they own
- Enforced via subquery: `business_id IN (SELECT id FROM business_profiles WHERE user_id = auth.uid())`

## Future Considerations

### Multi-Business Support
The current schema uses `UNIQUE(user_id)` constraints, enforcing one-to-one relationships.

To support multiple businesses per user:
1. Remove `UNIQUE` constraint from `business_profiles.user_id`
2. Add `is_primary` or `is_active` boolean flag
3. Update queries to specify which business to use
4. Update UI to allow business selection/switching

### Example Migration for Multi-Business:
```sql
-- Remove unique constraint
ALTER TABLE business_profiles DROP CONSTRAINT business_profiles_user_id_key;

-- Add primary business flag
ALTER TABLE business_profiles ADD COLUMN is_primary BOOLEAN DEFAULT FALSE;

-- Add business name uniqueness per user
ALTER TABLE business_profiles ADD CONSTRAINT unique_business_name_per_user 
  UNIQUE(user_id, business_name);
```

## Table Indexes

Indexes are created for optimal query performance:

```sql
-- business_profiles
CREATE INDEX idx_business_profiles_user_id ON business_profiles(user_id);

-- branding
CREATE INDEX idx_branding_business_id ON branding(business_id);
```

## Cascading Deletes

The schema uses `ON DELETE CASCADE` to maintain referential integrity:

- When a user is deleted → their business_profiles are deleted
- When a business_profile is deleted → its branding is deleted

This ensures no orphaned records in the database.

