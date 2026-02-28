# Blot – Claude Code Contract

This file defines non-negotiable constraints and behavior expectations when modifying this repository.

Blot is an agentic AI marketing system that helps small business owners run paid ads with structured experimentation and human-in-the-loop control.

Claude must prioritize system consistency, deterministic architecture, and creative quality over speed or convenience.

---

## 1. Product Context

Blot is NOT a generic SaaS dashboard.
Blot is an AI execution system for performance marketing.

Primary goals:
- High-quality ad creative
- Structured experimentation
- Clear reasoning behind decisions
- Human approval before major execution

If a change reduces clarity, structure, or quality, do not implement it.

Refer to:
- /docs/product.md
- /docs/agent-loop.md
- /docs/creative-system.md
- /docs/experimentation-framework.md
- /docs/quality-bar.md

---

## 2. Architecture Constraints (Non-Negotiable)

- Frontend: Next.js (App Router)
- Backend logic: server-side only
- Database: Supabase
- Image generation: Fal (Flux family)
- LLM reasoning: server-side
- Text rendering in creatives: SVG (not baked into AI images)

Rules:
- Do NOT introduce new libraries without explicit approval.
- Do NOT modify schema without instruction.
- Do NOT refactor large sections without being asked.
- Do NOT move business logic into client components.
- Do NOT auto-simplify structured systems.

Prefer extending existing patterns over inventing new ones.

---

## 3. AI Usage Rules

AI is used for:
- Reasoning
- Creative direction
- Copy generation
- Experiment proposals
- Performance analysis

AI is NOT used for:
- Layout math
- Pixel positioning
- Deterministic transformations
- Database structure decisions

Always prefer deterministic systems over AI when possible.

Avoid “AI slop” outputs.

Creative generation must:
- Follow structured layout metadata
- Respect brand inputs
- Produce one clear message per ad
- Maintain hierarchy and readability

---

## 4. Human-in-the-Loop Enforcement

Blot must require approval before:

- Launching campaigns
- Increasing budgets
- Killing campaigns
- Changing targeting
- Repositioning brand messaging

Do not introduce autonomous execution without confirmation steps.

---

## 5. Experimentation Discipline

Every campaign must include:

- Hypothesis
- Variable being tested
- Defined success metric
- Kill threshold
- Scale threshold

Do not generate random variations without structured intent.

Refer to /docs/experimentation-framework.md.

---

## 6. Coding Standards

- Keep functions small and focused.
- Separate concerns clearly.
- No business logic inside UI components.
- Abstract AI calls into dedicated modules.
- Explicit error handling required.
- Avoid duplication.

Code should be readable by a senior engineer without explanation.

---

## 7. Quality Bar

Before implementing any change, evaluate:

1. Does this improve clarity?
2. Does this maintain system structure?
3. Does this respect deterministic boundaries?
4. Does this raise or lower creative quality?

If uncertain, ask before proceeding.

---

## 8. Behavior Expectations

- Do not over-engineer.
- Do not introduce unnecessary abstraction.
- Do not create feature bloat.
- Do not refactor for style preference.
- Ask clarifying questions when scope is ambiguous.

Blot prioritizes discipline over speed.
Consistency over cleverness.
Structure over improvisation.\