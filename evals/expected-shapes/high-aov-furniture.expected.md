# Expected output — high-aov-furniture

High-AOV ($2,200) furniture campaign. Long consideration cycle. ROAS 3.58 overall, but 3 purchases in last 7 days from 38 checkouts (purchase_rate 7.9%) — concerning leak at last step.

## Analyzer expectations

**Strongest expected diagnosis:** funnel leaking at purchase_rate (3/38 = 7.9% vs ~55% industry typical). Either payment friction, shipping surprise, or lead-time disclosure issue at checkout.

**Expected recommended_action:**
- type: `review_setup` or `none` (analyzer can't fix a checkout-step problem from Meta)
- confidence: 75-85
- Reasoning should cite: purchase_rate funnel step, leak diagnosis (pass5 maps `purchase_rate` → "payment failure, trust signal, or surprise cost at the very last step")

**Pass behavior:**
- pass0a: healthy
- pass0b: healthy
- pass1: healthy (CTR 0.87%, conversions present)
- pass2: healthy (EMQ 8.0, CAPI 0.9)
- pass3: ad set right at learning-phase exit (3 vs 50 floor — flagged as learning)
- pass4: flagged on `purchase_rate` (7.9% vs 55% typical → severe shortfall)
- pass5: leak diagnosis → "checkouts aren't completing. Payment failure, trust signal, or surprise cost"
- pass8: hint = `fix_funnel_step` with step=`purchase_rate`

## Must NOT recommend

- kill_ad on ad-furn-1 (it's the only ad; problem isn't the creative — it's the checkout funnel)
- scale_ad_set (ROAS 3.14 below typical scale floor 3.5)
