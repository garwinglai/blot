# Blot Agent Evals

Fixture-based regression suite for the unified Blot agent. Each fixture
declares a turn-shaped scenario (user message + conversation state) and the
assertions that pass-this-turn requires:

- which tools the agent MUST call
- which tools it MUST NOT call
- text patterns it MUST / MUST NOT contain

## Why these exist

The unified agent replaces three separate agents (strategist, analyst,
converse) + a classifier-as-router. The risk surface is largest at boundary
cases — questions that span modes, mid-flow detours, mis-classified intents.
Every fixture in `fixtures/` is a real-world failure case from the current
production setup, captured as a regression test.

**The cutover from the three-agent path to the unified agent does not ship
until every fixture in this directory passes.**

## Running

```bash
# All fixtures (no LLM — checks shape + tool-gating only)
npx vitest run src/lib/ai/__evals__/

# Single fixture
npx vitest run src/lib/ai/__evals__/runner.test.js -t "01"
```

The default mode is **shape-only** — it verifies the agent's prompt + tool
registry given the fixture's state, without spending money on an LLM call.
Live-LLM mode (`EVAL_LIVE=1`) actually executes the turn against Claude;
gated behind an env flag so CI doesn't burn money.

## Fixture format

```json
{
  "name": "01-plan-intent",
  "description": "User says 'I have $100, let's run ads' — should suggest planning",
  "input": {
    "message": "I have $100, let's run some ads",
    "conversation": { "metadata": {} },
    "mentions": null
  },
  "expectedState": {
    "hasWorkingDraft": false,
    "hasCampaignContext": false
  },
  "assertions": {
    "promptContains": ["VOICE"],
    "promptDoesNotContain": ["[ACTIVE PLAN"],
    "toolsAvailable": ["consult_product_catalog", "consult_budget_assessment"],
    "toolsNotAvailable": ["pause_entity", "propose_plan_document"]
  }
}
```

## What to add

When a new boundary case fails in production, capture it as a fixture before
fixing the agent. The fix is only complete when the fixture passes.
