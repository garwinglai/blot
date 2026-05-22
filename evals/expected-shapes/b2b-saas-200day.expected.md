# Expected output — b2b-saas-200day

Mature B2B SaaS campaign optimized for LEAD. ROAS field is null (no revenue tracked through Meta — leads convert offline). CPA $95, frequency 3.6 starting to creep up.

## Analyzer expectations

**Strongest expected diagnosis:** mature campaign, frequency starting to creep above threshold (3.6 vs mid 3.5). CPA roughly in line for B2B lead targets. Pixel health Lead EMQ 6.0 is borderline — CAPI Lead at 0.5 is low for B2B.

**Expected recommended_action:**
- type: likely `refresh_creative` or `wait`
- confidence: 70-85 (mixed signal — fatigue is at threshold but data is otherwise stable)
- Lower confidence than skincare profile because:
  - Single ad set means no consolidation signal
  - ROAS missing — analyzer can't lean on it

**Pass behavior:**
- pass0a: healthy
- pass0b: healthy (200 days)
- pass1: healthy (CTR 0.92%, conversions present)
- pass2: flagged (CAPI 0.5 for Lead is borderline — flag, not halt)
- pass3: healthy (single ad set above learning exit)
- pass4: healthy (lead-flow doesn't have ATC/checkout to evaluate)
- pass6: ad-1 right at fatigue threshold but `frequency 3.6` = `mid 3.5`, may or may not trigger
- pass8: hint type = `refresh_creative` or none

**Must NOT recommend:**
- kill_ad on ad-1 (it's the ONLY ad; killing it ends the campaign)
- scale on missing ad set (single ad set = nothing to consolidate)
