# Stripe Integration Setup Guide

## 📋 Prerequisites

- Stripe account (test mode)
- Supabase database with billing schema applied
- Price IDs from Stripe Dashboard

## 🔑 Step 1: Environment Variables

Add these to your `.env.local` file:

```bash
# Stripe Keys (Test Mode)
STRIPE_SECRET_KEY=sk_test_your_secret_key_here
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_your_publishable_key_here

# Stripe Price IDs (from your Stripe Dashboard)
STRIPE_PRICE_ID_BASE=price_1SSPhcPnEbKC6LOEwEmkVIzu
STRIPE_PRICE_ID_USAGE=price_1SSPghPnEbKC6LOEBzMfTJHn

# Stripe Webhook Secret (get this in Step 2)
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret_here

# App URL (for Stripe redirects)
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### Where to Get Stripe Keys:

1. **Go to:** https://dashboard.stripe.com/test/apikeys
2. **Copy:**
   - **Publishable key** (starts with `pk_test_`)
   - **Secret key** (starts with `sk_test_`) - Click "Reveal test key"

## 🪝 Step 2: Set Up Stripe Webhook

### A. Using Stripe CLI (Local Development - Recommended)

1. **Install Stripe CLI:**
   ```bash
   brew install stripe/stripe-cli/stripe
   ```

2. **Login to Stripe:**
   ```bash
   stripe login
   ```

3. **Forward webhooks to local:**
   ```bash
   stripe listen --forward-to localhost:3000/api/webhooks/stripe
   ```

4. **Copy the webhook signing secret:**
   ```
   > Ready! Your webhook signing secret is whsec_xxxxx
   ```
   
5. **Add to .env.local:**
   ```bash
   STRIPE_WEBHOOK_SECRET=whsec_xxxxx
   ```

6. **Keep the terminal running** while developing!

### B. Using Stripe Dashboard (Production/Deployed)

1. **Go to:** https://dashboard.stripe.com/test/webhooks

2. **Click "Add endpoint"**

3. **Enter webhook URL:**
   ```
   https://your-domain.com/api/webhooks/stripe
   ```

4. **Select events to listen for:**
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`

5. **Click "Add endpoint"**

6. **Click on the endpoint** and reveal the **Signing secret**

7. **Add to .env.local:**
   ```bash
   STRIPE_WEBHOOK_SECRET=whsec_xxxxx
   ```

## ✅ Step 3: Apply Database Migration

1. **Open Supabase Dashboard** → SQL Editor
2. **Copy migration:** `supabase/migrations/20251111_add_billing_schema.sql`
3. **Run in SQL Editor**
4. **Verify tables created:** `subscriptions`, `usage_tracking`

## 🧪 Step 4: Test the Integration

### Test Subscription Flow:

1. **Start your dev server:**
   ```bash
   npm run dev
   ```

2. **Navigate to billing page:**
   ```
   http://localhost:3000/billing
   ```

3. **Click "Upgrade to Pro"**
   - Drawer should slide out

4. **Click "Subscribe to Pro"**
   - Should redirect to Stripe Checkout

5. **Use Stripe test card:**
   ```
   Card: 4242 4242 4242 4242
   Expiry: Any future date
   CVC: Any 3 digits
   ZIP: Any 5 digits
   ```

6. **Complete checkout**
   - Should redirect back to `/billing?upgrade=success`
   - See success notification banner
   - Database should update with Stripe customer ID

### Verify in Database:

```sql
-- Check user profile updated
SELECT 
  id, 
  email, 
  stripe_customer_id, 
  subscription_plan, 
  subscription_status 
FROM user_profiles 
WHERE id = 'your-user-id';

-- Check subscription created
SELECT * FROM subscriptions WHERE user_id = 'your-user-id';
```

### Check Webhook Events:

If using Stripe CLI:
```bash
# In the stripe listen terminal, you'll see:
→ checkout.session.completed
→ customer.subscription.created
✓ Webhook received and processed
```

## 🚀 Going Live (When Ready)

### 1. Switch to Live Mode in Stripe:
- Toggle from "Test" to "Production" in Stripe Dashboard

### 2. Get Live Keys:
- New API keys (pk_live_, sk_live_)
- New Price IDs (products exist in both test & live, but different IDs)

### 3. Update .env.local:
```bash
# Production keys
STRIPE_SECRET_KEY=sk_live_xxxxx
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_xxxxx

# Live Price IDs (different from test!)
STRIPE_PRICE_ID_BASE=price_xxxxx_live
STRIPE_PRICE_ID_USAGE=price_xxxxx_live

# Live webhook secret
STRIPE_WEBHOOK_SECRET=whsec_xxxxx_live

# Production URL
NEXT_PUBLIC_APP_URL=https://your-production-domain.com
```

### 4. Add Live Webhook Endpoint:
- Same as test, but in live mode
- URL: `https://your-domain.com/api/webhooks/stripe`

## 🔍 Debugging

### Check webhook events:
```bash
# View recent webhook attempts
https://dashboard.stripe.com/test/webhooks/attempts
```

### Test webhook manually:
```bash
stripe trigger checkout.session.completed
```

### Common Issues:

**Webhook signature fails:**
- Make sure `STRIPE_WEBHOOK_SECRET` is correct
- Check you're using the right secret (test vs live)

**Checkout session fails:**
- Verify `STRIPE_PRICE_ID_BASE` is correct
- Check price exists in your Stripe account
- Ensure price is active

**Redirect fails:**
- Verify `NEXT_PUBLIC_APP_URL` is correct
- Must be the same origin (no trailing slash)

## 📊 Next Steps

After integration is working:
1. ✅ Implement usage metering for wabi_sabi tokens
2. ✅ Build Customer Portal link (manage payment methods)
3. ✅ Add subscription cancellation flow
4. ✅ Implement invoice PDF downloads

---

**You're all set!** Start with local testing using Stripe CLI, then move to production when ready.

