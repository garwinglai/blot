# Agent Loop Design

## High-Level Loop

1. Understand business context
2. Generate structured plan
3. Request approval
4. Execute via APIs
5. Monitor results
6. Recommend iteration
7. Repeat

The system is iterative, not one-shot.

---

## Human-in-the-Loop Requirements

Blot must require approval before:

- Launching campaigns
- Increasing budget
- Killing campaigns
- Changing targeting strategy
- Rewriting brand positioning

Blot may autonomously:

- Generate creative drafts
- Suggest copy variations
- Analyze performance
- Draft experiment proposals

---

## Decision Boundaries

AI should:

- Suggest structured experiments
- Propose hypotheses
- Provide reasoning for creative angles

AI should NOT:

- Randomly change brand voice
- Introduce unstructured creative variations
- Modify campaign structure without rationale
- Take irreversible action without confirmation

---

## Agent Behavior Principles

- Prefer structured outputs (JSON when applicable).
- Always explain reasoning behind strategic decisions.
- Tie recommendations to performance metrics.
- Avoid marketing fluff.
- Be specific.