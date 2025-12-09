# Onboarding Data Structure

## Overview

The onboarding system separates concerns into three main areas:
1. **User-level tracking** - Onboarding progress and conversation state (in `user_profiles`)
2. **Business information** - Company details (in `business_profiles`)
3. **Brand information** - Brand identity and positioning (in `branding`)

## Table Structure

### 1. `user_profiles` (Onboarding Tracking)

**Purpose**: Track user onboarding progress and conversation state

**Columns Added**:
```sql
picture                 TEXT       -- Profile picture URL from OAuth
onboarding_completed    BOOLEAN    -- Whether user finished onboarding
onboarding_completed_at TIMESTAMPTZ -- When onboarding was completed
onboarding_state        JSONB      -- LangGraph state for resuming conversations
```

**Why here?**
- Onboarding is a **user-level** concern
- One onboarding flow per user
- Conversation state needs to persist across sessions
- Completion status determines user's access level

---

### 2. `business_profiles` (Business Data)

**Purpose**: Store business information collected during onboarding

**Complete Schema**:
```sql
id                     UUID        PRIMARY KEY
user_id                UUID        REFERENCES auth.users (UNIQUE)
business_name          TEXT        -- Name of the business
business_description   TEXT        -- What the business does
business_location      TEXT        -- Where the business operates
created_at             TIMESTAMPTZ DEFAULT NOW()
updated_at             TIMESTAMPTZ DEFAULT NOW()
```

**Why separate?**
- Clean separation: business data vs user data
- Enables future multi-business support (remove UNIQUE constraint)
- Business-specific data doesn't clutter user profiles

---

### 3. `branding` (Brand Identity)

**Purpose**: Store brand information for marketing content generation

**Complete Schema**:
```sql
id                    UUID        PRIMARY KEY
business_id           UUID        REFERENCES business_profiles (UNIQUE)
brand_colors          TEXT        -- Brand color palette
target_demographics   TEXT        -- Target audience description
target_locations      TEXT        -- Geographic targets (global, USA, Asia, etc.)
value_proposition     TEXT        -- What makes them unique
created_at            TIMESTAMPTZ DEFAULT NOW()
updated_at            TIMESTAMPTZ DEFAULT NOW()
```

**Why linked to business?**
- Branding belongs to the business, not the user
- Supports future multi-business scenarios
- Logical grouping: business → brand identity

---

## Data Relationships

```
User (auth.users)
    ↓
user_profiles (user info + onboarding tracking)
    ↓
business_profiles (business information)
    ↓
branding (brand identity)
```

**Key Points**:
- One user has one profile (user_profiles)
- One user has one business (currently, via UNIQUE constraint)
- One business has one brand (branding)
- Onboarding state flows with the user, not the business

---

## During Onboarding

### State Management Flow

1. **User starts chatting**
   ```javascript
   // Fetch onboarding_state from user_profiles
   const { data } = await supabase
     .from("user_profiles")
     .select("onboarding_state")
     .eq("user_id", userId)
     .single();
   ```

2. **After each message**
   ```javascript
   // Save conversation state back to user_profiles
   await supabase
     .from("user_profiles")
     .update({ onboarding_state: newState })
     .eq("user_id", userId);
   ```

3. **Business info collected**
   ```javascript
   // Save to business_profiles
   await supabase
     .from("business_profiles")
     .upsert({
       user_id: userId,
       business_name: "...",
       business_description: "...",
       business_location: "..."
     });
   ```

4. **Brand info collected**
   ```javascript
   // Get business_id, then save branding
   const businessProfile = await supabase
     .from("business_profiles")
     .select("id")
     .eq("user_id", userId)
     .single();
   
   await supabase
     .from("branding")
     .upsert({
       business_id: businessProfile.id,
       brand_colors: "...",
       target_demographics: "...",
       target_locations: "...",
       value_proposition: "..."
     });
   ```

5. **Onboarding complete**
   ```javascript
   // Mark completion in user_profiles
   await supabase
     .from("user_profiles")
     .update({
       onboarding_completed: true,
       onboarding_completed_at: new Date().toISOString()
     })
     .eq("user_id", userId);
   ```

---

## Using the Data

### Check if user completed onboarding
```javascript
const { data: profile } = await supabase
  .from("user_profiles")
  .select("onboarding_completed")
  .eq("user_id", userId)
  .single();

if (!profile.onboarding_completed) {
  router.push("/onboarding");
}
```

### Get all user info for marketing
```javascript
const { data } = await supabase
  .from("user_profiles")
  .select(`
    full_name,
    email,
    business_profiles (
      business_name,
      business_description,
      business_location,
      branding (
        brand_colors,
        target_demographics,
        value_proposition
      )
    )
  `)
  .eq("user_id", userId)
  .single();

// Access like:
// data.full_name
// data.business_profiles.business_name
// data.business_profiles.branding.brand_colors
```

### Get just business and brand
```javascript
const { data: business } = await supabase
  .from("business_profiles")
  .select(`
    *,
    branding (*)
  `)
  .eq("user_id", userId)
  .single();
```

---

## Design Rationale

### Why put onboarding tracking in user_profiles?

✅ **Pros**:
- Onboarding is fundamentally a user-level state
- Easy to check onboarding status alongside user auth
- Conversation state naturally belongs with the user
- Simpler queries for "is user onboarded?"

❌ **Alternative (in business_profiles)** would mean:
- Need to check business_profiles existence for every auth check
- Confusing ownership: does the business track onboarding or the user?
- Harder to handle edge cases (user starts onboarding but never creates business)

### Why separate business_profiles from user_profiles?

✅ **Pros**:
- Clean separation of concerns (user vs business data)
- Enables future multi-business support
- Keeps user_profiles lightweight
- Business can have business-specific relationships (campaigns, assets, etc.)

### Why link branding to business_profiles not user_profiles?

✅ **Pros**:
- Brand belongs to business, not user
- Supports future scenarios: user manages multiple businesses
- Logical data hierarchy: business → brand
- RLS policies are cleaner (users access branding through business ownership)

---

## Future: Multi-Business Support

To support multiple businesses per user:

1. **Remove unique constraint**:
   ```sql
   ALTER TABLE business_profiles 
   DROP CONSTRAINT business_profiles_user_id_key;
   ```

2. **Add active business tracking**:
   ```sql
   ALTER TABLE user_profiles 
   ADD COLUMN active_business_id UUID REFERENCES business_profiles(id);
   ```

3. **Update queries to specify which business**:
   ```javascript
   const { data } = await supabase
     .from("business_profiles")
     .select("*")
     .eq("id", activeBusinessId)
     .single();
   ```

The current structure makes this transition smooth!

---

## Summary

| Table | Purpose | Key Data |
|-------|---------|----------|
| `user_profiles` | User info + onboarding tracking | onboarding_completed, onboarding_state |
| `business_profiles` | Business information | business_name, description, location |
| `branding` | Brand identity | colors, demographics, target_locations, value_proposition |

**The Golden Rule**: 
- User owns onboarding → `user_profiles`
- User owns business → `business_profiles`
- Business owns brand → `branding`

