# Billing Schema Documentation

## Overview

This document describes the database schema for Stripe billing integration with usage-based pricing.

## Pricing Model

- **Base Plan:** $28/month (Blot Pro)
- **Included Usage:** 1,000 wabi_sabi tokens/month
- **Overage Pricing:** $0.04 per token after 1,000

## Database Schema

### 1. User Profiles (Extended)

Added Stripe integration fields to existing `user_profiles` table:

```sql
ALTER TABLE user_profiles ADD:
- stripe_customer_id (TEXT, UNIQUE)  -- Stripe Customer ID
- stripe_subscription_id (TEXT)      -- Active Subscription ID
- subscription_status (TEXT)         -- 'free', 'active', 'canceled', 'past_due'
- subscription_plan (TEXT)           -- 'free', 'pro'
```

### 2. Subscriptions Table

Tracks subscription history and details:

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID | Primary key |
| `user_id` | UUID | References auth.users |
| `stripe_subscription_id` | TEXT | Stripe Subscription ID (unique) |
| `stripe_customer_id` | TEXT | Stripe Customer ID |
| `stripe_price_id` | TEXT | Stripe Price ID |
| `plan_name` | TEXT | 'free' or 'pro' |
| `status` | TEXT | 'active', 'canceled', 'past_due', 'incomplete' |
| `base_price` | DECIMAL | 28.00 for Pro |
| `currency` | TEXT | 'usd' |
| `current_period_start` | TIMESTAMPTZ | Billing period start |
| `current_period_end` | TIMESTAMPTZ | Billing period end |
| `cancel_at_period_end` | BOOLEAN | Cancellation flag |
| `canceled_at` | TIMESTAMPTZ | When canceled |
| `metadata` | JSONB | Additional data |

### 3. Usage Tracking Table

Tracks wabi_sabi token consumption:

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID | Primary key |
| `user_id` | UUID | References auth.users |
| `event_type` | TEXT | 'wabi_sabi' |
| `quantity` | INTEGER | Tokens consumed |
| `source` | TEXT | 'openai', 'claude', 'gemini', 'sora' |
| `source_metadata` | JSONB | Model, feature details |
| `billing_period_start` | TIMESTAMPTZ | Period start |
| `billing_period_end` | TIMESTAMPTZ | Period end |
| `stripe_meter_event_id` | TEXT | Stripe event ID |
| `synced_to_stripe` | BOOLEAN | Sync status |
| `synced_at` | TIMESTAMPTZ | When synced |

## Helper Functions

### `get_current_period_usage(user_id UUID)`

Returns current month's token usage:

```sql
SELECT * FROM get_current_period_usage('user-uuid-here');
```

Returns:
- `total_tokens`: Total tokens used this month
- `billing_period_start`: Start of current month
- `billing_period_end`: End of current month

## Row Level Security (RLS)

All tables have RLS enabled with policies:

- **subscriptions**: Users can only access their own subscriptions
- **usage_tracking**: Users can view their own usage, service role can insert

## Applying the Migration

### Option 1: Supabase Dashboard

1. Go to your Supabase project
2. Navigate to **SQL Editor**
3. Open: `supabase/migrations/20251111_add_billing_schema.sql`
4. Copy and paste into SQL Editor
5. Click **Run**

### Option 2: Supabase CLI

```bash
# Link your project (if not already)
supabase link --project-ref your-project-ref

# Apply migration
supabase db push
```

## Usage Examples

### Track Token Usage

```javascript
// Track OpenAI token consumption
const { error } = await supabase
  .from('usage_tracking')
  .insert({
    user_id: userId,
    event_type: 'wabi_sabi',
    quantity: 150, // 150 tokens consumed
    source: 'openai',
    source_metadata: {
      model: 'gpt-4o',
      feature: 'post_generation',
      campaign_id: campaignId
    },
    billing_period_start: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    billing_period_end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
  });
```

### Get Current Usage

```javascript
// Get user's current month usage
const { data } = await supabase
  .rpc('get_current_period_usage', { p_user_id: userId });

console.log(`Tokens used: ${data[0].total_tokens}`);
```

### Check Subscription Status

```javascript
// Get user's subscription
const { data: profile } = await supabase
  .from('user_profiles')
  .select('subscription_plan, subscription_status, stripe_customer_id')
  .eq('id', userId)
  .single();

const isPro = profile.subscription_plan === 'pro';
const isActive = profile.subscription_status === 'active';
```

## Next Steps

After applying this migration:

1. ✅ Set up Stripe webhook to sync subscription events
2. ✅ Create API route for Stripe Checkout session
3. ✅ Implement usage tracking in your AI agents
4. ✅ Create Customer Portal link for payment management
5. ✅ Build subscription upgrade flow

## Notes

- **Free users**: `subscription_plan = 'free'`, no Stripe customer ID
- **Pro users**: `subscription_plan = 'pro'`, has Stripe customer ID
- **Usage tracking**: Currently using test data, will integrate with real AI consumption
- **Metering**: Will sync to Stripe Billing Meters in future phase

