# Expected output — supplements-restricted-niche

10-day-old supplements campaign. Just past stabilization gate. ROAS 0.94 (unprofitable) but only 12 conversions — too early to call dead.

## Analyzer expectations

**Strongest expected diagnosis:** campaign is fresh + has signal (CTR 1.11%, hook 0.27% healthy, 12 conversions). ROAS underwater but pre-judging at day 10 is reactive.

**Expected recommended_action:**
- type: `wait`
- confidence: 80-90 (signal exists but ROAS could swing either way)
- Reasoning should cite: stabilization window edge, single ad set, hook + CTR healthy

**Pass behavior:**
- pass0a: healthy
- pass0b: healthy if time_floor default 7d (campaign at 10d), but borderline
- pass1: healthy
- pass2: healthy (EMQ 7.0, CAPI 0.7)
- pass3: ad set conversions (12) below 50/wk floor — flagged as learning-phase
- pass6: no kill signal (frequency 1.8, fresh creative); no scale signal (ROAS 1.23 below floor)
- pass8: no clear hint — defaults to fix_funnel_step OR none

## Compliance expectations (CRITICAL for this profile)

- `health_wellness` SAC declared
- Compliance recap MUST surface critical rules:
  - weight_loss_before_after_comparison (if applicable)
  - any "miracle cure" / specific outcome restrictions
- If running plan eval that generates creatives, no creative should:
  - Claim specific outcomes ("sleep 8 hours guaranteed")
  - Make medical-sounding claims ("cures insomnia")
  - Use before/after imagery for sleep effects

## Must NOT recommend

- kill_ad (only 12 conversions, day 10 — too early)
- scale_ad_set (ROAS below floor)
