# BLOT-ANALYSIS-DESIGN

Status: **Design locked, pre-build** · Date: 2026-06-21 · Branch target: TBD

How Blot analyzes a running campaign and recommends what to do about it. This is
the source of truth for the analysis surface (the campaign-detail "Analysis" tab
and the chat `analyze` path). Build against it.

---

## 1. The one conviction

**The LLM's analysis is only as good as the fact sheet you hand it.**

So the work splits cleanly, and the split never moves:

- **Deterministic code gathers facts and does math.** It never judges, never
  decides, never sets a threshold-as-verdict.
- **The LLM judges.** Given a complete, correct fact sheet, it produces the read
  and the ranked recommendations — in a single pass. It never does arithmetic and
  never invents a number.
- **Deterministic guards are a thin safety net** on the LLM's output — for the few
  mistakes that cost real money or that must never be omitted.

If Blot's analysis is ever wrong, the fix is almost always "the fact sheet was
incomplete or mislabeled," not "add another rule." Spend the effort there.

This is the CLAUDE.md rule (deterministic over AI for math; AI for reasoning) and
`feedback_surface_the_llm` applied to analysis.

---

## 2. The pipeline — three steps, one LLM call

```
gatherFacts(campaign)   → deterministic: pull Meta + business context, do all
                          arithmetic, flag validity. Returns a hierarchical fact sheet.
reason(factSheet)       → ONE structured LLM call: verdict + ranked recommendations.
guard(recommendations)  → deterministic: drop unsafe/incoherent recs, resolve targets.
```

That is the whole system. No fan-out, no per-entity agents, no multi-pass
pipeline. One tree in, one call, guarded out.

**Why one call (not a per-entity fan-out):** the recommendations have to explain
the campaign verdict *in terms of* what's happening at the ad level — top-down to
find where, bottom-up to explain why and set the altitude of the fix. That
synthesis is only possible with the **whole tree in one context**. A per-ad agent
can't see the campaign story, so it can't go back up. The single-context call is
what makes hierarchical reasoning work — it's a feature, not a shortcut.

---

## 3. gatherFacts — the hierarchical fact sheet (where quality is won)

A great media buyer reasons over a specific set of facts at three levels. The job
here is to assemble exactly those, **pre-computed and plainly labeled**, as a tree.

```
campaign {
  objective              // what it's paid to produce (purchase/lead/...) — drives the funnel
  validity               // delivery, tracking, budget — see §5
  state                  // effective_status, dormancy (days since last spend)
  money                  // spend, results, cost-per-result, ROAS, profit verdict, confidence
  funnel                 // each stage: count + step-rate + INFLOW (volume reaching it)
  trend                  // the one metric over time, period-over-period delta, frequency/fatigue
  maturity               // age, days-with-spend, learning state
  account_history        // this campaign's own past rates — the only benchmark we trust
  ad_sets[] {
    own metrics          // spend, cost-per-result, ROAS, audience, status
    pct_of_campaign_spend  // budget share → exposes misallocation
    learning_state       // learning / learning_limited / done (+ progress toward exit)
    significance         // enough data to judge? trustworthy | too_early
    ads[] {
      own metrics        // spend, CTR, frequency, cost-per-result, ROAS
      pct_of_adset_spend // budget share within the set
      fatigue            // rising frequency + decaying performance
      significance       // trustworthy | too_early
    }
  }
}
```

Rules for the fact sheet:

- **Every node carries its own facts AND its share of its parent's spend.** Budget
  share is what lets the LLM see a loser eating 40% of spend or a winner starved.
- **Every rate carries the volume behind it (inflow).** The LLM must know which
  rates are trustworthy and which are noise (a 0/3 drop-off is not a leak).
- **Money is judged on THEIR break-even, not a benchmark.** Profit verdict =
  ROAS vs `1/margin`, or the ROAS-less fallback: cost-per-purchase vs
  `revenue_per_order × margin`. `revenue_per_order` comes from
  `resolveRevenuePerOrder` (past-campaign AOV → product basket AOV → list price).
  Margin is the load-bearing input; without it, profit is `null` ("can't confirm").
- **No industry-benchmark grading.** An external benchmark may appear as optional,
  sourced *context* ("similar businesses see ~X"), never as the thing that decides
  good/bad. The campaign's own history is the real comparator.
- **State is a fact — feed it, don't pre-judge it** (§5).

### Scale guard (large campaigns)

A campaign with many ad sets × many ads bloats the sheet. Don't fan out and don't
silently truncate. Within each ad set, include the **top and bottom ads by spend**
(the ones that move the verdict) and **note `"summarized N low-spend ads"`** so the
LLM (and the user) know coverage was bounded. Silence about truncation reads as
"covered everything" when it didn't.

---

## 4. reason — the single LLM call

One structured-output call. The system prompt encodes the **method**, traversed
top-down then bottom-up:

1. **Validity first.** If it's not delivering or tracking is broken, that's the
   headline — outranks any performance read.
2. **Money.** Profitable vs their break-even, or honestly "can't confirm" when the
   inputs are missing.
3. **Localize, top-down.** Campaign → which ad set → which ad. Use funnel shape +
   inflow, not a benchmark. Compare siblings (ads within a set, sets within the
   campaign) — the tells are the outliers.
4. **Explain, bottom-up.** Roll the ad/ad-set findings back up to explain the
   campaign verdict, and set the **altitude of the fix**: a creative problem fixes
   at the ad, an audience problem at the ad set, a budget/structure problem at the
   campaign.
5. **Respect confidence, maturity, and state.** Thin data / still-learning /
   not-live → prefer waiting or the coherent move, never a hard scale/kill.
6. **Pick the move.** Ground every recommendation in a specific number, in dollars.
   The single best move first. Silence beats a weak recommendation.

### Output schema (recommendations-first)

```
{
  health: "winning" | "okay" | "needs_attention" | "broken" | "too_early",
  read:   "one short paragraph — verdict, then the why, plain language",
  recommendations: [{
    action:     <executable verb from the vocabulary, §6>,
    target:     "campaign" | "adset:N" | "ad:N",
    why:        "grounded in the entity's own number, framed in money",
    confidence: "high" | "medium" | "low",
    urgency:    "now" | "soon" | "monitor"
  }]   // 0–3, ranked. Empty array is valid.
}
```

Two things make the recommendations *great*: the action vocabulary is a small fixed
set the system can actually **execute or route** (a rec is never a dead end), and
"0–3, ranked, silence allowed" forces the one best move to the top instead of a
laundry list.

Copy rules (CLAUDE.md): plain language, dollar context on every metric, no em
dashes, no semicolons, no jargon without explanation.

---

## 5. State awareness — feed the state, guard the consequence

Blot must understand learning / learning-limited, active, paused, rejected,
dormant ("dead a while — reboot?"), budget-exhausted. The boundary:

| Bucket | Rule | What's in it |
|---|---|---|
| **Feed (LLM judges)** | Diagnostic context. Wrong judgment costs an opinion, not money. | learning / learning-limited, active, frequency, dormancy, age, days-with-spend, pacing, every per-entity number |
| **Guard: validity (guaranteed to surface)** | A binary fact that must never be dropped and outranks any performance read. | rejected/disapproved, not-delivering, budget exhausted, pixel-not-firing |
| **Guard: action↔state coherence** | Stops a rec that's invalid or money-losing *given* the state. | no scale/kill on a non-live campaign; no kill/hard-scale below significance or still-learning; no scale when profit unconfirmed |

The states themselves are **Feed**. They are context for judgment, not safety
issues. They get deterministic treatment only when a state makes an *action*
incoherent.

Two clarifying examples:

- **"Dead 9 days — reboot?"** Feed the dormancy fact + the last-known numbers. The
  LLM decides whether to reboot at all (seasonal? budget ran out? stale creative →
  a fresh campaign may beat rebooting one that re-enters learning). The guard only
  ensures the recommended *action* matches the state — you can't "scale" something
  that's off; the coherent moves are unpause / relaunch / new campaign.
- **"Learning limited."** Feed the learning state + progress toward the ~50/week
  exit + the usual causes (audience too small, budget too low, too many ad sets
  splitting conversions). The LLM decides wait vs broaden vs raise budget vs
  consolidate. Feed the fact that a >20% budget change resets learning, so the LLM
  weighs that cost itself — a *fact with a consequence*, not a guard. The guard:
  don't kill or hard-scale an entity still in early learning.

Why validity is the one place determinism beats judgment: it's not that the LLM
would *decide* wrong — it's that a rejected campaign or dead pixel must never be
*omitted*, and you can't trust a generative model to surface it 100% of the time.
So we compute it and inject it as a guaranteed finding; the LLM narrates but can't
drop it.

---

## 6. Action vocabulary + guard

A small, fixed set so every recommendation is executable or routable:

**Meta actions** (execute on approval, HITL): `scale_budget`, `reduce_budget`,
`pause_ad`, `pause_adset`, `promote_winner`, `refresh_creative`, `test_angle`,
`test_audience`, `unpause` / `relaunch`.

**Platform actions** (the owner acts on Blot, not Meta — rendered as a navigation
CTA, no Meta call): `link_product`, `fix_pixel`, and similar. These surface as
findings carrying a CTA, never as Meta lifecycle actions.

### guard(recommendations) — the deterministic safety net

The LLM is trusted for judgment, not for safety. On its output:

- Resolve `target` → real Meta id at any level; **drop hallucinated targets.**
- **Block spend-up** (`scale_budget`, `promote_winner`) when profit is unconfirmed.
- **Block kill / hard-scale** below significance or while still learning.
- **Block live actions** on a campaign that isn't live; only unpause/relaunch/
  new-campaign are coherent there.
- Dedup.

These are the moves that cost money if the LLM gets them wrong, so they are code,
not prose.

---

## 7. What we deliberately leave out (simplicity)

- **No multi-agent pipeline.** One call. Fan-out is for problems that don't fit one
  context; analysis fits.
- **No hardcoded threshold tables and no external-benchmark grading.** Facts + LLM
  judgment + their own history.
- **No invented "impact scores."** The LLM ranks; we don't multiply normalized
  numbers (`feedback_no_invented_scores`).
- **No verification pass by default.** The guards cover the irreversible mistakes.
  The *only* place a second LLM call would ever be justified is a skeptic reviewing
  `kill` and large `scale` recs — and we don't start there.

---

## 8. Reuse vs replace (keep the build clean)

Reuse what's already right; don't rebuild it:

- **Reuse:** `resolveRevenuePerOrder` (revenue-per-order cascade), the objective
  profiles in `objectiveProfiles.js` (funnel shape per objective), the operational
  /validity check pattern in `operationalChecks.js`, the lifecycle-action execution
  path (`runLifecycleAction.js`) and the `lifecycle_actions` / `diagnosis_results` /
  `campaign_health_scores` persistence (no schema change).
- **Carry forward from the recent fix:** profit verdict needs a real bar (no
  ROAS≥1 default); per-stage inflow gate on leak detection; profit-unconfirmed
  blocks spend-up; platform-action-as-finding-with-CTA.
- **Drop / demote:** hardcoded per-stage benchmark bands as a *grading* input.
  Leak localization moves to funnel shape + LLM judgment; account history stays as
  the comparator; any external benchmark is optional sourced context only.

The deterministic gather is the main new code, and it should read like a clean
fact-assembler: pull, compute, label, return the tree. No cleverness, no hidden
thresholds, no bandaids.

---

## 9. Build order

1. **gatherFacts → the hierarchical fact sheet** (campaign → ad_sets → ads, with
   per-node metrics, budget share, inflow, significance, state). The bulk of value.
2. **reason → the single LLM call** (system prompt = the §4 method; schema = §4).
3. **guard → state/significance/profit-aware action filter** (§6).
4. **Wire to the existing Report tab + persistence.** Recommendations render as the
   primary surface; the read above them; numbers as collapsed evidence.

Each step is independently testable: the fact sheet is a pure function of a Meta
fetch + business context; the guard is a pure function of (recommendations,
factSheet). Test those deterministically; the LLM call is the only non-deterministic
piece and it sits between two tested layers.
