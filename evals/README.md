# Evals — Synthetic regression suite for Blot's LLM-driven decisions

Blot's LLM calls (plan generation, vision pass, analyzer synthesis) are the parts most prone to silent regression: a prompt tweak or model swap can break creative quality without breaking a single unit test. This eval suite freezes a small set of representative business profiles, runs them through the live services, and grades the output along two axes:

- **Deterministic checks** — math, compliance, Meta constraints, internal consistency, citation validity. Boolean pass/fail.
- **LLM judges** — angle quality, strategy coherence, etc. 1-5 scores with reasoning.

## Quick start

```bash
# Run every profile through every runner
npm run eval

# Run a single profile
npm run eval -- --profile skincare-dtc-50day

# Run a specific runner only
npm run eval -- --runner analyzer

# Skip LLM judges (faster + cheaper for CI on every commit)
npm run eval -- --no-llm
```

The runner writes a JSON report to `evals/reports/<timestamp>.json` and prints a console summary.

## Layout

```
evals/
  profiles/              ← JSON fixtures (one per business archetype)
  expected-shapes/       ← Markdown describing what "good output" looks like for each profile
  runners/               ← Per-system runners (plan, cohort, analyzer, vision)
  checks/                ← Pure-JS deterministic checks
  judges/                ← LLM-driven judges (1-5 scores)
  cli.js                 ← CLI entry point
  reportFormatter.js     ← Console + JSON output
  reports/               ← Generated reports (gitignored)
```

## Adding a new profile

1. Drop a JSON fixture in `profiles/`. See `_profileSchema.js` for the shape.
2. Write the expected-shape markdown in `expected-shapes/` matching the profile name.
3. Run `npm run eval -- --profile <name>` to see the deltas.

## Adding a new check

Each check is a pure function:

```js
export function checkBudgetMath(output, profile) {
  return { name: "budget_math", passed: boolean, reason: "..." };
}
```

Register it in the runner's check list. Tests live in `evals/__tests__/`.

## Adding a new judge

LLM judges follow the same pattern as the threshold generator: a Zod schema for structured output + a system prompt that grades the response.

```js
export async function judgeAngleQuality({ output, profile }) {
  return { name: "angle_quality", score: 1-5, reasoning: "..." };
}
```

Multi-judge consensus comes free — the runner averages scores across judges when both grade the same axis.

## Maintenance

- Quarterly review: same cadence as `playbooks/COMPLIANCE_MAINTENANCE.md`. Update fixtures when industry benchmarks shift; update expected shapes when product direction changes.
- Per-fix review: when a real user reports a regression, add a fixture that reproduces it.
