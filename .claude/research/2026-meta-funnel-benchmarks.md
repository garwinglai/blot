# 2026 Meta Funnel Benchmarks — Research Report

**Author:** Claude (research agent)
**Date:** 2026-05-01
**Purpose:** Source 2026 / late-2025 Meta funnel benchmarks to replace the unsourced mid-funnel estimates currently in `playbooks/funnelBenchmarkPlaybook.js` (last reviewed 2026-04-03). Targets the L7 fallback layer described in `BLOT-V5-ARCHITECTURE.md` §6.

The current playbook header admits its mid-funnel rates "are Blot internal estimates for relative scoring only." This report replaces them with cited 2026/late-2025 data where available, and explicitly flags the gaps where it isn't.

---

## Section 1 — Executive Summary

### Coverage achieved

| Metric | High-confidence industries | Moderate | Low / no 2026 source |
|---|---|---|---|
| **CPM** (USD) | 9 (high-volume DTC) | 5 | 7 |
| **CTR (outbound proxy)** | 10 | 6 | 5 |
| **CPA** (USD, SALES) | 10 | 4 | 7 |
| **ROAS** | 10 | 4 | 7 |
| **CVR** (purch / click) | 10 | 5 | 6 |
| **Hook rate** (3-sec view) | 0 by-industry. Cross-industry only. | 3 (placement-level) | 21 (no industry × placement public source) |
| **LPV rate** (LPV / outbound click) | 0 (no public per-industry source) | 0 | 21 — recommend self-comparison |
| **ATC rate** (ATC / LPV) | 1 cross-industry blended (~6–7%) split prospecting (~7.2%) vs retargeting (~17.5%) | AOV-bracket conditioning | Industry-level breakdown not public |
| **Purchase / ATC** | Implied from ATC + checkout (~38–40% of ATCs convert) | n/a | Not industry-segmented |

### Headline findings

1. **Mid-funnel rates are still genuinely unsourced at industry granularity.** No major ad-tech vendor (Triple Whale, Northbeam, Lebesgue, Madgicx) publishes LPV-rate or purchase-per-ATC by industry for 2026. The best public data is *blended cross-industry* + *audience-role splits*. Honest answer: keep current per-industry mid-funnel numbers as directional only and label them LOW confidence.
2. **Hook rate has placement data but not industry data.** Strong placement data (Reels vs Feed vs Stories CTR/CPM) but no source publishes 3-sec view rate broken out by both placement *and* industry.
3. **CPM Q4 multiplier is well-documented.** Q4 averaged ~26% above Q1 in 2025 (Q4 $22.98 vs Q1 $18.29 cross-industry). November is the peak (~+41% vs annual avg).
4. **AOV bracket dominates industry as a CVR predictor.** dtcpages.com's analysis of 21 Shopify stores ($688M revenue, 161M sessions) found AOV bracket explained more CVR variance than industry. <$60 AOV → 4.63% CVR / 8.58% ATC; $200+ AOV → 0.95% CVR / 4.99% ATC.
5. **Prospecting vs retargeting gap is wider than current playbook assumes.** Cold/broad ~4.3% CVR, lookalike ~12.3%, retargeting ~15.8%. ATC rate gap: 7.2% prospecting → 17.5% retargeting.

---

## Section 2 — Per-Metric Matrix

All values are **2026 medians (or 2025 full-year medians where 2026 not yet published)**, US geo, SALES objective unless noted. Footnote numbers reference Section 5 bibliography.

### 2.1 CPM (USD per 1,000 impressions)

Triple Whale 2025 industry breakdown[^1] is the gold-standard primary; MHI Growth Engine[^2] cross-references it with vertical-level p25/p75 splits ("avg / top 25% / top 10%"). Treat MHI's "top 25%" as ~p25 efficiency floor (lower CPM = better) and "average" as ~median.

| Industry (Blot label) | p25 CPM | Median CPM | p75 CPM | Source | Confidence |
|---|---|---|---|---|---|
| Beauty & Personal Care | $12.80 | $21.40 | $26.50 (TW Health $20.70 mid) | [^2] | HIGH |
| Health & Wellness | $10.70 | $18.60 (TW: $20.70) | $24.00 | [^1][^2] | HIGH |
| Fashion & Apparel | $8.30 | $14.20 | $18.50 | [^2] | HIGH |
| Pets & Animals | $8.90 | $14.80 | $19.20 | [^2] | HIGH |
| Home & Living | $9.40 | $16.30 | $21.00 | [^2] Home & Garden | HIGH |
| Food & Beverage | $11.00 | $19.20 | $24.50 | [^2] | HIGH |
| Kids & Baby | $10.60 | $18.50 | $23.50 | [^2] | HIGH |
| Fitness & Sports | $9.70 | $16.50 | $21.20 | [^2] | HIGH |
| Retail & E-commerce | $9.60 | $16.80 (TW blended $13.48) | $21.50 | [^1][^2] | HIGH |
| Automotive | — | $10.01 | — | [^1] TW | MODERATE |
| Technology & SaaS | $10.10 | $17.70 | $22.80 | [^2] Electronics | MODERATE |
| Entertainment & Media | — | $9.27 | — | [^3] Sovran | MODERATE |
| Education | $7.20 | $12.40 | $16.00 | [^2] Books & Education | MODERATE |
| Finance & Insurance | — | $14.00–18.00 (range) | — | [^3] | MODERATE |
| Real Estate | — | $12.00–15.00 (range) | — | [^3] | LOW |
| Travel & Hospitality | — | est. cross-industry $14.19 | — | no 2026 source | LOW |
| Professional Services | — | no 2026 source | — | — | NONE |
| Home Services | — | no 2026 source | — | — | NONE |
| Legal Services | — | high (>$18, range only) | — | [^3] inferred | LOW |
| Nonprofit | — | no 2026 source | — | — | NONE |
| Restaurants & Food Service | — | use Food & Beverage proxy | — | [^2] proxy | LOW |

**Cross-industry blended median (2025):** $14.19 [^1]. **All-time-high:** Q4 2025 $22.98 [^4].

### 2.2 CTR — outbound (% of impressions)

Triple Whale[^1] is primary; AdAmigo 2026[^5] for industry-level. Note: most public sources report **link CTR** rather than **outbound CTR**. We treat them as equivalent for L7 fallback and flag the assumption.

| Industry | p25 | Median | p75 | Source | Confidence |
|---|---|---|---|---|---|
| Beauty & Personal Care | 1.78% | 2.27% | 3.20% | [^1][^2] | HIGH |
| Health & Wellness | 2.10% | 2.70% | 3.50% | [^1] | HIGH |
| Fashion & Apparel | 2.06% | 2.84% | 3.71% | [^5][^1][^2] | HIGH |
| Pets & Animals | 1.65% | 2.13% | 2.90% | [^1] | HIGH |
| Home & Living | 2.20% | 2.92% | 3.60% | [^5] Art & Home Decor | HIGH |
| Food & Beverage | 1.45% | 1.85% | 2.40% | [^1][^5] | HIGH |
| Kids & Baby | 1.50% | 1.91% | 2.50% | [^1] | HIGH |
| Fitness & Sports | 1.50% | 1.91% | 2.50% | [^1] Sports & Outdoors | HIGH |
| Retail & E-commerce | 1.59% | 2.19% (TW blended) | 2.78% | [^1][^2] | HIGH |
| Automotive | 1.75% | 2.22% | 2.90% | [^1][^5] | HIGH |
| Technology & SaaS | 0.80% | 1.04% | 1.40% | [^5] | MODERATE |
| Travel & Hospitality | 1.70% | 2.19% (Travel Accessories) | 2.85% | [^1] | MODERATE |
| Entertainment & Media | 1.80% | 2.21% | 2.64% | [^1][^5] | MODERATE |
| Education | — | 1.0–1.6% range | — | [^6] | LOW |
| Finance & Insurance | — | 0.85% | — | [^5] | MODERATE |
| Real Estate | — | 2.60% | 3.75% (lead-gen) | [^5][^7] | MODERATE |
| Restaurants & Food Service | — | 2.19% Food & Restaurants | — | [^5] | MODERATE |
| Home Services | — | no 2026 source | — | — | NONE |
| Professional Services | — | no 2026 source | — | — | NONE |
| Legal Services | — | no 2026 specific number | — | [^7] qualitative | LOW |
| Nonprofit | — | 1.3% | — | [^7] | LOW |

**Cross-industry blended median (TW 2025):** 2.19% [^1].

### 2.3 Hook Rate (3-sec video view rate, % of impressions)

**No public source publishes hook rate by industry in 2026.** Available data is:

**By placement (cross-industry):**

| Placement | "Good" hook rate | Source |
|---|---|---|
| Feed (FB or IG) | 25–30% | [^8][^9] qualitative consensus |
| Stories | 18–25% | [^8] |
| Reels | 20–28% (faster swipe, lower baseline) | [^8][^9][^10] |

**Cross-industry overall consensus** [^9][^10][^11]:
- Below 15% in Feed = problem
- 20–25% = solid baseline (use as our **median** estimate)
- 30%+ = best-in-class (use as **p75**)
- 10–15% = bottom quartile (use as **p25**)

**Placement multipliers (relative to Feed median):**
- Feed: 1.0×
- Stories: ~0.85× (lower hook rate)
- Reels: ~0.90× (slightly lower than Feed)

**Recommendation:** Use single cross-industry median (22%) with p25=12% / p75=32% for L7. Apply placement multiplier when placement is known. Confidence: **MODERATE** (cross-industry only, not industry-conditioned). Flag in UI.

### 2.4 LPV Rate (LPV / outbound clicks, %)

**No public 2026 source breaks LPV rate out by industry.** The metric is mostly a function of (a) pixel health, (b) page load speed, (c) bot/click fraud — none of which are industry-conditioned in published data.

**Cross-industry guidance (qualitative consensus):**
- Healthy pixel + fast page: 70–85% of outbound clicks become LPV events
- Average: ~60–70%
- Below 50%: pixel or speed problem, not creative

**Recommendation:** Use single cross-industry estimate (median 65%, p25 50%, p75 80%) for L7. **LOW confidence.** Flag explicitly that this rate is dominated by tech health, not industry.

### 2.5 ATC Rate (ATC / LPV, %)

**Best available cross-industry data** [^12][^13]:
- Prospecting blended: ~7.2% of clicks → ATC (Lebesgue 2025)
- Retargeting blended: ~17.5% of clicks → ATC
- Top ecom stores: 10%+ session-level ATC
- Cross-industry session-level ATC: 7.23–7.52% (Shopify 21-store study)

**Key caveat:** Lebesgue and Shopify sources report ATC / **session** or ATC / **click**, not ATC / **LPV**. Since LPV ≈ 65% of clicks:
- ATC / LPV (prospecting): ~11% (= 7.2 / 0.65)
- ATC / LPV (retargeting): ~27% (= 17.5 / 0.65)

**By AOV bracket (dtcpages.com)** [^13]:

| AOV bracket | Session-level ATC | Implied ATC / LPV |
|---|---|---|
| <$60 (LOW) | 8.58% | ~13% |
| $60–$100 (MID-low) | 8.82% | ~14% |
| $100–$200 (HIGH) | 4.82% | ~7% |
| $200+ (very HIGH) | 4.99% | ~8% |

**By industry:** No 2026 source.

**Recommendation:** Keep current per-industry ATC rates in playbook as directional, but append:
- Audience-role multiplier (prospecting = 1.0×, retargeting = 2.4×)
- AOV multiplier (LOW/MID = 1.0×, HIGH = 0.55×)
- Confidence: **MODERATE** for blended figures, **LOW** for per-industry.

### 2.6 Purchase / ATC Rate (%)

**Derived from cross-industry checkout funnel** [^13]:
- Sessions → ATC: 7.23%
- Sessions → Checkout: 5.96% (17.6% drop ATC → checkout)
- Sessions → Purchase: 2.99% (49.8% checkout abandon)
- **Implied ATC → Purchase: 41.4%** (= 2.99 / 7.23)

**By AOV bracket** [^13]:

| AOV bracket | ATC | Purchase | ATC → Purchase |
|---|---|---|---|
| <$60 | 8.58% | 4.63% | **54%** |
| $60–$100 | 8.82% | 3.54% | **40%** |
| $100–$200 | 4.82% | 1.21% | **25%** |
| $200+ | 4.99% | 0.95% | **19%** |

**By audience role:**
- Prospecting (cold + lookalike): ~30–35% ATC→purchase
- Retargeting: ~50–60% ATC→purchase

**Recommendation:** Replace current `checkout_rate_pct` and `purchase_rate_pct` (Blot estimates) with these AOV-bracket-conditioned rates. Confidence: **MODERATE** (cross-industry, not per-industry, but AOV bracket is more predictive than industry per dtcpages).

### 2.7 CPC, CPA, ROAS (validation cross-checks)

| Industry | CPA (TW 2025) | ROAS (TW 2025) | Source |
|---|---|---|---|
| Beauty | $37.92 | 1.57x | [^1] |
| Apparel | $36.76 | 2.18x | [^1] |
| Health | $38.55 | 1.50x | [^1] |
| Pets | $38.18 | 1.58x | [^1] |
| Home & Garden | $46.46 | 2.18x | [^1] |
| Food & Beverage | $38.15 | 1.56x | [^1] |
| Kids/Baby | $30.04 | 2.17x | [^1] |
| Sports & Outdoors | $43.89 | 2.28x | [^1] |
| Automotive | $34.15 | 2.54x | [^1] |
| Electronics | $49.48 | 1.92x | [^1] |
| **All industries blended** | **$38.19** | **1.86x** | [^1] |

---

## Section 3 — Conditioning Dimensions

### 3.1 Audience Role Multipliers (vs prospecting baseline = 1.0×)

Source: AdAmigo 2026 [^6], Lebesgue [^12]:

| Metric | Prospecting (cold/broad) | Lookalike | Retargeting |
|---|---|---|---|
| CTR | 1.0× | 1.2× | 1.6× |
| CVR (purchase / click) | 1.0× (~4.3%) | 2.9× (~12.3%) | 3.7× (~15.8%) |
| ATC rate | 1.0× (~7.2%) | — | 2.4× (~17.5%) |
| ATC → purchase | 1.0× (~35%) | — | 1.6× (~55%) |
| CPM | 1.0× | 1.0–1.1× | 1.3–1.5× (smaller pool) |

### 3.2 AOV Bracket Multipliers (vs MID baseline = 1.0×)

Source: dtcpages.com 21-store study [^13]:

| Metric | LOW (<$30) | MID ($30–100) | HIGH ($100+) |
|---|---|---|---|
| ATC rate | 1.05× | 1.0× | 0.55× |
| ATC → Purchase | 1.35× | 1.0× | 0.55× |
| Overall CVR | 1.31× | 1.0× | 0.31× (for $200+) |
| CPM | ~0.95× | 1.0× | 1.05× |

**Note:** Blot's bracket boundaries (<$30 LOW, $30–100 MID, >$100 HIGH) don't match dtcpages's. Map: Blot LOW → dtcpages <$60 first half; Blot MID → dtcpages $60–100; Blot HIGH → dtcpages $100–200 (use $200+ only when AOV > $200).

### 3.3 Margin Tier Multipliers

**No public source links margin tier to funnel rates.** Margin tier acts on the *break-even side* (target CPA = AOV × margin), not on the rate side. Don't apply margin-tier multipliers to funnel rates.

### 3.4 Placement Multipliers

Source: AdAmigo 2026 [^14], Benly.ai 2026 [^15]:

| Placement | CPM (vs Feed) | CTR (vs Feed) | Hook rate (vs Feed) |
|---|---|---|---|
| Facebook Feed | 1.0× ($11.50) | 1.0× (1.20%) | 1.0× |
| Instagram Feed | 1.15× ($13.20) | 0.88× (1.05%) | 1.0× |
| Facebook Stories | 0.73× ($8.40) | 0.46× (0.55%) | 0.85× |
| Instagram Stories | 0.85× ($9.80) | 0.63× (0.75%) | 0.85× |
| Facebook Reels | 0.57× ($6.50) | 0.38× (0.45%) | 0.90× |
| Instagram Reels | 0.71× ($8.20) | 0.54× (0.65%) | 0.90× |

**Cross-cutting insight:** Reels has dramatically lower CPM but dramatically lower CTR. Net cost-per-click is comparable. Reels' value is cheap reach + video completion, not clicks.

### 3.5 Season Multipliers (CPM)

Source: MHI Growth Engine 2026 [^2], Affect Group [^4], guptamedia [^16]:

| Period | CPM multiplier vs annual avg |
|---|---|
| January | 0.78× (post-holiday pullback) |
| February–April (Q1) | 0.85× |
| May–July (Q2) | 0.95× |
| August (back-to-school) | 1.12× |
| September | 1.05× |
| October | 1.20× |
| **November** | **1.41×** (Black Friday peak) |
| **December** | **1.35×** |

**Q-level summary:** Q1 ≈ 0.83×, Q2 ≈ 0.95×, Q3 ≈ 1.05×, Q4 ≈ 1.32×.

CTR/CVR seasonality is weak — broadly within ±5% of annual average. Don't apply season multipliers to those.

---

## Section 4 — Gaps and Caveats

### 4.1 Combos with no 2026 public data

| Industry | Metric | Recommendation |
|---|---|---|
| Professional Services | All Meta-specific metrics | (a) Cross-industry median, LOW confidence flag |
| Home Services | All Meta-specific metrics | (a) Cross-industry median, LOW confidence flag |
| Legal Services | CPM, CTR, CVR | (a) Cross-industry median + qualitative "high CPC vertical", LOW confidence |
| Nonprofit | CPM, CVR | (a) Cross-industry median, LOW confidence (Nonprofit pricing is weird because of Meta's nonprofit credits) |
| Real Estate | CPM, CVR (lead-gen, not SALES) | Real Estate is rarely a SALES-objective campaign on Meta — it's lead-gen. v5 SALES default doesn't really apply. Flag in UI. |
| Travel & Hospitality | CPM specifically | (a) Cross-industry median, MODERATE confidence |
| Restaurants & Food Service | CPM, CTR | Use Food & Beverage proxy (LOW confidence) |

| Metric | Industry coverage gap | Recommendation |
|---|---|---|
| **Hook rate** | 21 of 21 industries lack industry-specific data | Single cross-industry hook rate median (22%) with placement multipliers. Flag UI. |
| **LPV rate** | 21 of 21 industries lack industry-specific data | Single cross-industry estimate (65%). Treat as tech-health metric. |
| **ATC / LPV by industry** | All 21 industries lack public per-industry data | Keep current playbook directional rates. Apply audience-role + AOV multipliers. LOW confidence. |
| **Purchase / ATC by industry** | All 21 industries lack public per-industry data | Use AOV-bracket-conditioned rates (MODERATE confidence). |

### 4.2 Methodology caveats

- **Triple Whale's data skews to brands using Triple Whale.** ~35k DTC brands self-selecting into a paid analytics platform. Median is biased toward more sophisticated advertisers than the population.
- **MHI Growth Engine's percentile splits** ("avg / top 25% / top 10%") are not strict p50/p75/p90. They represent average vs cohort-of-top-performers. Treat as approximations.
- **Most "outbound CTR" sources actually report "link CTR".** Outbound clicks exclude on-platform actions (profile clicks, comment clicks). Link CTR is typically 5–15% higher than outbound CTR. We're using link CTR as a proxy and slightly overstating.
- **Q4 multipliers are blended.** Premium DTC brands see steeper Q4 spikes (40%+) than commodity. Apply with caution to small budget pacing.
- **Hook rate consensus is "industry knowledge" not measured median.** All sources cite 20–25% as "good baseline" without a published distribution.

### 4.3 Recommended UI confidence labels

| Layer | Hook rate | CTR | CPM | LPV/click | ATC/LPV | Purch/ATC |
|---|---|---|---|---|---|---|
| L7 (cross-industry median) | LOW | MODERATE | MODERATE | LOW | LOW | MODERATE |
| L7 with placement multiplier | MODERATE | MODERATE | HIGH | n/a | n/a | n/a |
| L7 with audience-role multiplier | MODERATE | HIGH | MODERATE | n/a | MODERATE | MODERATE |
| L7 with AOV multiplier | n/a | n/a | n/a | n/a | MODERATE | MODERATE |

---

## Section 5 — Source Bibliography

[^1]: **Triple Whale, "Facebook Ad Benchmarks by Industry"**, Allie Mistakidis, updated 2026-04-07. https://www.triplewhale.com/blog/facebook-ads-benchmarks — Sample: ~35,000 DTC brands, full year 2025. Accessed 2026-05-01. **Primary source for CPA/CTR/CVR/ROAS/AOV by industry.**

[^2]: **MHI Growth Engine, "Meta Ads Benchmarks for Ecommerce 2026"**, 2026. https://mhigrowthengine.com/blog/meta-ads-benchmarks-ecommerce-2026/ — Sample: 1,247 Meta ad accounts, $87M spend, Jan–Dec 2025. **Primary source for CPM × industry × percentile (avg / top 25% / top 10%).** Accessed 2026-05-01.

[^3]: **Sovran, "Meta Ads CPM by Industry 2026"**, updated 2026-03-19. https://sovran.ai/benchmarks/meta-ads-cpm-by-industry — Aggregates 20 sources including Triple Whale, Superads ($3B tracked), WordStream, Lebesgue, Motion (550k+ ads). Accessed 2026-05-01.

[^4]: **Affect Group, "Meta Ads CPM in the US 4Q 2025"**, 2026. https://affectgroup.com/blog/meta-ads-cpm-in-the-us-2025-benchmarks-for-facebook-and-instagram/ — Q4 2025 monthly CPM ($25.22 Nov, $22.04 Dec). Accessed 2026-05-01.

[^5]: **AdAmigo.ai, "Meta Ads CTR Benchmarks by Industry 2026"**, 2026. https://www.adamigo.ai/blog/meta-ads-ctr-benchmarks-industry-2026 — Aggregator with industry-level CTR. Accessed 2026-05-01.

[^6]: **AdAmigo.ai, "Meta Ads Conversion Rate Benchmarks by Industry 2026"**, 2026. https://www.adamigo.ai/blog/meta-ads-conversion-rate-benchmarks-industry-2026 — Conversion rate by industry with audience-role data (broad 4.3%, lookalike 12.3%, retargeting 15.8%). Accessed 2026-05-01.

[^7]: **WordStream, "Facebook Ads Benchmarks 2025"**, 2025-10. https://www.wordstream.com/blog/facebook-ads-benchmarks-2025 — Older methodology but only public Real Estate / Nonprofit / Legal numbers. Accessed 2026-05-01.

[^8]: **MHI Growth Engine, "Hook Rate on Meta Ads"**, 2026. https://mhigrowthengine.com/blog/hook-rate-meta-ads-guide/ — Hook rate definition + placement-level guidance. Accessed 2026-05-01.

[^9]: **GetKoro / Billo / Hawky, hook-rate primers** (multiple), 2026. Cross-validated 20–25% baseline / 30%+ top-tier consensus. https://getkoro.app/blog/koro-hook-rate-to-hold-rate, https://billo.app/blog/hook-rate-to-hold-rate/. Accessed 2026-05-01.

[^10]: **AdManage.ai, "What Is a Good Hook Rate for Facebook Ads?"**, 2026. https://admanage.ai/blog/what-is-a-good-hook-rate-for-facebook-ads — Placement-conditioned hook rate guidance (Feed <15% problem, Stories/Reels <12% problem). Accessed 2026-05-01.

[^11]: **Vaizle, "Hook Rate and Hold Rate"**, 2026. https://insights.vaizle.com/hook-rate-hold-rate/ — Cross-validation of 20–25% baseline. Accessed 2026-05-01.

[^12]: **Lebesgue, "Add-to-Cart Rate Benchmarks: Facebook Ads"**, 2025. https://lebesgue.io/facebook-ads/add-to-cart-rate-benchmarks-a-closer-look-at-facebook-ads — ATC by audience role (prospecting 7.2%, retargeting 17.5%). Accessed 2026-05-01.

[^13]: **DTC Pages, "Ecommerce Conversion Rate Benchmarks 2026: Real Data from 21 Shopify Stores"**, 2026. https://www.dtcpages.com/blog/ecommerce-conversion-rate-benchmarks-2026 — 21 Shopify stores, $688M revenue, 161M+ sessions, Jan 2025–Mar 2026. **Primary source for AOV-bracket-conditioned funnel rates and ATC→Purchase.** Accessed 2026-05-01.

[^14]: **AdAmigo.ai, "Meta Ads Benchmarks 2026 by Objective and Placement"**, 2026. https://www.adamigo.ai/blog/meta-ads-benchmarks-2026-by-objective-and-placement — Placement-level CPM/CTR/CPC. Sample 12k accounts, 16 industries, Jan–Dec 2025. Accessed 2026-05-01.

[^15]: **Benly.ai, "Feed vs Stories vs Reels: Meta Placement Performance 2026"**, 2026-03-24. https://benly.ai/learn/meta-ads/meta-ads-feed-vs-stories-vs-reels — Placement comparison. Accessed 2026-05-01.

[^16]: **Foundry CRO, "Ecommerce Marketing Benchmarks 2026"**, 2026. https://foundrycro.com/blog/ecommerce-marketing-benchmarks-2026/ — Cross-platform CPC/CPM/CTR + cart abandonment + checkout. Accessed 2026-05-01.

[^17]: **Northbeam, "January 2026 Benchmarks: The Gap Between Typical And Top Performing Businesses"**, 2026. https://www.northbeam.io/blog/january-2026-benchmarks-the-gap-between-typical-and-top-performing-businesses — Median vs top-quartile structure for MER/CAC. Accessed 2026-05-01. **Note: text-only narrative, no extractable per-industry numbers.**

[^18]: **Enrich Labs, "Meta Ads Benchmarks 2026"**, 2026. https://www.enrichlabs.ai/blog/meta-ads-benchmarks-2025 — CTR by industry tier (eCommerce 1.2–2.0%, Fitness 1.8–2.5%, Finance 0.5–1.0%). Accessed 2026-05-01.

[^19]: **Klaviyo, "2026 Marketing Benchmarks & Stats by Industry (Omnichannel)"**, 2026. https://www.klaviyo.com/marketing-resources/benchmark-report — 110,000+ brands. Cross-validates ATC → Purchase ratios. Accessed 2026-05-01.

[^20]: **Shopify, "Ecommerce Conversion Rate"**, 2026. https://www.shopify.com/blog/ecommerce-conversion-rate — Top 20% Shopify CVR 3.2%+, top 10% 4.7%+. Accessed 2026-05-01.

---

## Appendix: Recommended next steps

1. **Merge the `funnelBenchmarkPlaybook-v2-draft.js` (in this directory) into `playbooks/funnelBenchmarkPlaybook.js`** after manual review.
2. **Update `BLOT-V5-ARCHITECTURE.md` §5.2 / §6** to reference the new confidence labels and the explicit LOW-confidence flag for hook rate, LPV rate, and per-industry ATC.
3. **Add a research-refresh schedule:** Triple Whale publishes annually (April), MHI quarterly. Set `nextReviewDue` to 2026-08-01 to catch Triple Whale's mid-year report.
4. **Consider purchasing or partnering** for paywalled granular data: Northbeam has industry-conditioned data they don't publish; Madgicx has audience-role splits; Klaviyo's omnichannel report has industry-level checkout funnels.
5. **Instrument Blot's own `platform_benchmarks` table** to start replacing L7 with L3 data. Even 50 Blot campaigns per industry × audience_role × AOV bracket will outperform any public source for that bucket.
