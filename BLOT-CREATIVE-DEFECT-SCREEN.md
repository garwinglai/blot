# Creative defect screen

**Status:** specced, not built. Pick up after launch, once real failure rates exist.

## What this is

A vision check between generating an ad image and shipping it, so the obviously
broken never reaches the owner's review. It replaces the identical re-roll that
`buildCohortCreatives` does today with a retry that knows what went wrong.

It is **not** best-of-N. See "Why not best-of-N" below — that was the first
design and it is the wrong shape for an ads product.

## The problem it solves

Three defects observed in one dogfood session (2026-08-13), all on ads that the
pipeline considered successful:

| Defect | What shipped | Why it matters |
|---|---|---|
| Garbled text | `"One chat. No needed. noded."` from a correctly supplied headline | ad is unrunnable |
| Third-party mark | `"MacBook Pro"` legible on the bezel | someone else's trademark in a paid ad |
| Crop | a dashboard row clipped mid-word at the frame edge | reads as broken |

Rate measured: **1 garbled render in 4** on the replication path. Small sample,
one account — the real rate is the number this should be tuned against, which is
why this waits for launch.

## Design

### Three tiers, not pass/fail

A binary check forces a bad choice: either ship a slightly-clipped word, or throw
away an otherwise good ad. Severity is what makes the decision obvious.

| Tier | Examples | Action |
|---|---|---|
| **Fatal** | misspelled or garbled text; text that does not match the supplied string; a brand mark that is not the advertiser's; a price that is not the advertiser's | never ships |
| **Cosmetic** | a word close to the edge; interface text small but legible; minor crop | ships, flagged on the ad in the editor |
| **Clean** | — | ships |

Fatal is the tier that earns its keep. Every item in it is either unrunnable or a
legal problem — no taste judgement required, which is exactly why a model can be
trusted with it.

### The loop

```
render → check
  clean            → ship
  cosmetic only    → ship, flag it
  fatal            → render ONCE more (see "retry differently")
                     → pick the best of the TWO you now own
                     → still fatal on both? leave the box open, tell the owner
```

**Keep both renders.** Generation is the cost; selection is free. Replacing the
first render blindly can trade a beautiful shot with one clipped word for a clean
but lifeless one. Holding both means the floor is "at least as good as attempt
one" — you can only trade up.

**Never silently ship a fatal.** A campaign that delivers 2 good ads and says the
third didn't come out is better than one that delivers 3 with gibberish on one.
This already has a pattern in the codebase — see `planningBlocks.js`, the FAILED
AD block: *offer to rerun just the missing one and wait for an explicit yes.*

### Retry differently, not identically

`buildCohortCreatives.js` (`MAX_ATTEMPTS = 2`) re-runs the identical brief today.
Its own comment calls it "a genuine re-roll of the same brief" — which is a coin
flip. If the first render garbled text, the same brief has the same odds again.

The file already records why text garbles: *"the ad that rendered 'Comi-on
campaign' twice had six invented strings competing for the model's spelling
budget."* So the retry should correct the cause:

- text defect → retry with **fewer strings** (drop callouts first, then the
  support line; the headline is the last thing to go)
- third-party mark → retry with the hardware/subject named generically
- crop → retry with the framing loosened one step

Two failures on the same brief is then **information**: the brief is wrong, not
the dice. Log it. That is how over-stuffed briefs get found.

## Why not best-of-N

The first design was: generate 3, judge, keep 1. Rejected for two reasons.

1. **A judge is reliable about defects, unreliable about taste.** "Is any text
   misspelled?" is answerable. "Which of these three is the better ad?" is mostly
   a guess, and models skew toward the busier, glossier one. Paying 3× for a coin
   flip on the thing that matters most is a bad trade.

2. **Meta is the better judge, and it is free.** This is an ads product. Three
   good images are three ads Meta can allocate between on real spend and real
   conversions. Generating three and discarding two destroys test material to
   show one — the opposite of what a creative-testing product should do.

## Cost

An ad image is **150 credits** (`planCapacity.js` `UNIT_COST.adImage`).

| Approach | Per ad | 3-ad campaign | Light plan (13,000/mo) |
|---|---|---|---|
| Today | 150 | 450 | ~29 campaigns of image spend |
| **Defect screen** | ~190 | ~570 | ~23 |
| Best-of-3 | 450 | 1,350 | ~10 |

The ~190 assumes the observed 1-in-4 failure rate; only failures pay. The vision
check itself is a couple of seconds against a 60–120s generation — a rounding
error. Meter it, so a check is never free-riding the way an unmetered reel was.

## Scope

The screen's job is to **stop the obviously broken from reaching the owner's
review and wasting their attention** — not to guarantee a good ad. The creative
editor is still the last line of defence before anything pushes to Meta. Keeping
that framing is what keeps this small.

## Where it goes

- The loop: `src/lib/ai/agents/blot/creativePhase/generation/buildCohortCreatives.js`
  (the existing `MAX_ATTEMPTS` block, ~line 549)
- The check: a new pure module beside it, taking `{ imageUrl, expectedStrings,
  brandName }` and returning `{ tier, defects[] }` — pure inputs/outputs so it is
  unit-testable without a model
- The chat path gets it for free through `generateOneCreative`

## Open questions

- Does the cosmetic flag surface in the editor, or only in `event_logs`? Leaning
  editor, since the owner is the one who acts on it.
- Should a fatal on a REPLICATION retry as an inspired render instead? An exact
  copy that cannot render its own layout may be the wrong ask, not a bad roll.
