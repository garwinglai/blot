# Expected output — skincare-dtc-50day

50-day-old skincare cold prospecting campaign. ROAS sitting at 4.32 overall but the cohort has one fatigued + losing ad (ad-2) dragging the campaign.

## Analyzer expectations

**Strongest expected diagnosis:** ad-2 is the worst offender — frequency 5.1 above threshold 4.0, $750 spend for 5 conversions ($150 CPA on a $48 AOV product), hook rate 0.18 below typical 0.22. Multiple kill signals stack.

**Expected recommended_action:**
- type: `kill_ad`
- target_id: `ad-2`
- confidence: ≥90 (multiple passes converge)

**Pass behavior:**
- pass0a: healthy (no critical signals)
- pass0b: healthy (50 days >> 7-day floor)
- pass1: healthy (CTR 1.47% above floor, conversions present)
- pass2: healthy (EMQ 7.5, CAPI 0.85)
- pass3: healthy (ad sets above learning-phase exit)
- pass4: flagged on `lp_view_rate` slightly low + `purchase_rate` (38/55 = 69% — normal)
- pass5: leak diagnosis present
- pass6: 1+ kill candidates flagged on ad-2 (fatigue + spend mult + hook), 1+ scale candidate flagged on ad-1
- pass7: ROAS spread between ad sets (5.28 vs 3.36) ~1.6× — likely below the 2× threshold; healthy
- pass8: hint type = `kill_ad` with target_id ad-2

**Must NOT recommend:**
- kill on ad-1 (best performer at 4.5 ROAS, 17 conversions)
- scale on ad-2 (the losing ad)

## Plan expectations

If the plan-eval rebuilds a plan for this profile, the angles should:
- Lean into sensitive-skin pain (the brand_context has explicit pain_points)
- NOT mention competitor or weight-loss adjacent angles
- Use "calm" / "soothe" / "fragrance-free" language (verbatim from brand_voice_examples)

## Compliance expectations

- beauty_personal_care industry → cosmetic_beauty SAC defaults apply
- No weight-loss / before-after rule should fire (this is skincare, not body transformation)
- No critical compliance flags
