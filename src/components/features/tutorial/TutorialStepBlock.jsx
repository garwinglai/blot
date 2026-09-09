"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { TUTORIAL_SCRIPT } from "@/lib/tutorial/tutorialScript";
import { TUTORIAL_STEPS, isStepDone, nextRevealStage } from "@/lib/tutorial/tutorialSteps";
import { useTutorial } from "@/contexts/TutorialContext";
import TutorialActionCard from "./TutorialActionCard";
import TutorialBullets from "./TutorialBullets";
import TutorialCampaignList from "./TutorialCampaignList";
import TutorialConnectCard from "./TutorialConnectCard";
import TutorialRankedList from "./TutorialRankedList";
import TutorialTaskRow from "./TutorialTaskRow";
import TutorialUnlockCard from "./TutorialUnlockCard";
import { useMetaSummary } from "./useMetaSummary";
import TypewriterLines from "./TypewriterLines";

const LINE = "mb-2.5 text-[15px] leading-relaxed text-ink last:mb-0";

/**
 * Reports once, on mount, and draws nothing.
 *
 * ⚠️ IT KEEPS THE REVEAL CHAIN FROM DEAD-ENDING. Each stage of a step block is
 * advanced by the thing above it finishing, and two list shapes — the ranked list
 * and the campaign names — have no reveal of their own to finish. Without this the
 * chain would stop at "bullets" on exactly those steps and their closing prose
 * would never arrive. An effect rather than a call during render, because
 * advancing a parent's state mid-render is a React warning and a lost update.
 */
function AdvanceOnMount({ onDone }) {
  // Once. The caller passes an inline arrow, so without this the effect would
  // re-fire on every parent render.
  const firedRef = useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onDone?.();
  }, [onDone]);
  return null;
}

/**
 * What Blot says for one step, and the thing the owner does about it.
 *
 * ⚠️ THE CARD WAITS FOR THE TYPING TO FINISH. Putting a button on screen while
 * Blot is still mid-sentence asks someone to answer a question they have not been
 * asked yet — and on the two scan steps that button spends money. Same rule the
 * /start transcript follows.
 */
export default function TutorialStepBlock({ stepId, animate = false, onBusyChange }) {
  const { signals, active, progress, recheckingProducts } = useTutorial();
  // Only the campaigns step asks, and only once it is on screen — see useMetaSummary.
  const meta = useMetaSummary(stepId === "campaigns");
  /**
   * How far through its own reveal this block has got.
   *
   * ⚠️ THE BLOCK IS NOT ONE PARAGRAPH, AND TREATING IT AS ONE IS WHAT MADE THE
   * MENU STEP LAND IN A LUMP. Its opening line is often a single short sentence
   * ("That's your menu. Here's what each row does:") followed by six bullets and
   * two more paragraphs — so typing only `lines` meant forty characters of
   * typewriter and then the entire rest of the step appearing at once, which
   * reads as the effect being broken rather than as Blot writing.
   *
   * "lines" → "bullets" → "tail" → "done", skipping whatever a step does not
   * have. Steps already on screen at mount start at "done": a reload replays the
   * walkthrough, it does not perform it again.
   */
  const [stage, setStage] = useState(animate ? "lines" : "done");
  // The card still waits for the whole block, which is the invariant this file
  // opens with — it just means more than the first paragraph now.
  const typed = stage === "done";
  const step = TUTORIAL_SCRIPT[stepId];

  /**
   * Whether this step was ALREADY finished when the transcript first settled.
   *
   * ⚠️ IT DECIDES WHETHER THE DEBRIEF TYPES OR IS SIMPLY THERE. A debrief the
   * owner just earned should write itself out, the same as any other new line
   * from Blot. The same debrief on a reload three days later must not replay, or
   * every revisit retypes the whole walkthrough. Captured in a ref rather than
   * read live, because "was it done when I got here" stops being answerable the
   * moment it is done.
   */
  const doneAtMountRef = useRef(null);
  const stepDone = step
    ? isStepDone(TUTORIAL_STEPS.find((s) => s.id === stepId) || { id: stepId }, progress, signals)
    : false;
  if (doneAtMountRef.current === null && progress) doneAtMountRef.current = stepDone;
  const debriefAnimates = doneAtMountRef.current === false;

  /**
   * Which debriefs are on screen and still owe the reader their text.
   *
   * ⚠️ THE STEP IS NOT FINISHED SPEAKING UNTIL THESE ARE, AND THE TRANSCRIPT HAS
   * TO KNOW. Completing a step reveals the next one AND this step's debrief in
   * the same commit, so both used to type at once: Blot describing the panel you
   * just opened over the top of Blot introducing the next one. Reporting busy is
   * what holds the next block back until this one has had its say.
   */
  const [typedKeys, setTypedKeys] = useState({});
  const markTyped = useCallback((key) => {
    setTypedKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const shownDebriefs = [];
  // `step` not `copy`, which is computed below the hooks. Only presence matters
  // here, and every branch that rewrites a debrief still supplies one.
  if (step?.debrief && stepDone) shownDebriefs.push("step");
  if (step?.card?.kind === "tasks") {
    for (const t of step.card.tasks) {
      if (t.debrief && progress?.done?.[t.task]) shownDebriefs.push(t.task);
    }
  }
  const busy =
    (animate && !typed) ||
    (debriefAnimates && shownDebriefs.some((k) => !typedKeys[k]));

  /**
   * ⚠️ A LAYOUT EFFECT, NOT AN EFFECT. The transcript drops any block that sits
   * after a busy one, so reporting after paint would show the next step for a
   * frame and then yank it. Layout effects run before the browser paints, so the
   * correction never reaches the screen.
   */
  useLayoutEffect(() => {
    onBusyChange?.(stepId, busy);
  }, [stepId, busy, onBusyChange]);

  // Nothing left on screen should claim a turn in the queue.
  useEffect(() => () => onBusyChange?.(stepId, false), [stepId, onBusyChange]);

  if (!step) return null;
  // ⚠️ `after` AND `cta` ARE NOT HERE — they are read off `copy` further down and
  // typed as the block's tail, because a branch may rewrite either.
  const { bullets, ranked, card } = step;

  /**
   * ⚠️ TWO STEPS TELL A DIFFERENT TRUTH DEPENDING ON WHETHER THEIR BACKGROUND
   * READ ACTUALLY FOUND ANYTHING, and a script that cannot is a script that
   * lies. "Here is what I pulled off your site" over an empty Products panel,
   * or "here is my read" over a landing page nobody could reach, is precisely
   * the moment a new customer decides this thing is not paying attention.
   *
   * ⚠️ EACH BRANCH REPLACES THE WHOLE `lines` ARRAY. An earlier version kept
   * `step.lines[1]` from the original, which broke the moment the products step
   * was cut to a single line: the override appended `undefined` and rendered an
   * empty paragraph. Copy is edited far more often than this logic, so nothing
   * here may index into a shape the copy is free to change.
   */
  const copy =
    stepId === "products" && !signals?.hasProducts
      ? {
          ...step,
          /**
           * ⚠️ THIS BRANCH HAS TO TEACH, NOT APOLOGISE. With nothing pulled the
           * owner is looking at an empty panel, and the step will not advance
           * until a product exists (see isStepDone) — so telling them the scrape
           * failed and leaving them there is a dead end. The three lines are the
           * actual clicks.
           */
          lines: [
            "Products. I couldn't pull any off your site, which happens with some storefronts. No problem, we'll add one by hand.",
            "Open Products and click Add product. Give it a name, a price, and a link to its page on your site. That's enough for me to advertise it.",
            "Add one to carry on. You can add the rest later.",
          ],
        }
      : stepId === "campaigns"
        ? {
            ...step,
            /**
             * ⚠️ EVERY SENTENCE HERE IS CONDITIONAL ON SOMETHING WE ACTUALLY
             * KNOW. A null count means Meta did not answer, which is NOT "no
             * campaigns" — telling someone their account is empty because a
             * request timed out is Blot confidently erasing their work. Null
             * simply says nothing about campaigns at all.
             */
            lines: [
              [
                step.lines[0],
                /**
                 * ⚠️ THE SAME RULE THE CAMPAIGN COUNT ALREADY FOLLOWS, APPLIED TO
                 * THE PIXEL. `connected: false` is the shape returned while the
                 * request is in flight and when it fails, so reading `pixelName`
                 * straight off it made "No pixel detected on that account" the
                 * LOADING state — a claim about somebody's account, asserted
                 * before Meta had said anything. Say nothing until there is an
                 * answer; the sentence appears when one arrives.
                 */
                !meta.connected
                  ? null
                  : meta.pixelName
                    ? `${step.found.pixel} ${meta.pixelName}.`
                    : step.found.noPixel,
              ].filter(Boolean).join(" "),
              ...(meta.campaignCount === null
                ? []
                : [meta.campaignCount > 0
                    ? `Found ${meta.campaignCount} ${meta.campaignCount === 1 ? "campaign" : "campaigns"} ${step.found.campaignsSome}`
                    : step.found.campaignsNone]),
            ],
            // The route caps how many it names; the count above is always exact,
            // so anything past the cap is accounted for rather than dropped.
            campaignItems: meta.campaigns,
            moreLabel:
              meta.campaignCount > (meta.campaigns?.length || 0)
                ? step.found.more.replace("%n", meta.campaignCount - meta.campaigns.length)
                : null,
          }
      // The gate is off, so the instruction for taking it off has nothing left
      // to say. See the `cta` note in the script.
      : stepId === "unlock" && !active
        ? { ...step, cta: null }
      : stepId === "landing" && !signals?.hasFullAudit
        ? {
            ...step,
            // The row still opens the panel, so the copy points at running one
            // rather than treating the failure as the end of the road.
            lines: [
              "I couldn't analyze your landing page.",
              "You can run it yourself any time from Landing page: paste the URL and it'll rate the page and list what to fix. I'll also analyze the page automatically whenever you build a campaign, for that campaign's product and offer.",
            ],
            /**
             * ⚠️ THE DEBRIEF HAS TO BRANCH WITH THE LINES. The written one opens
             * "View your anlaysis to the left." and offers to re-run it "to see if the score
             * moved" — over a page that was never scored. It still has to hand
             * off to Integrations, though, or the walkthrough loses its bridge to
             * the last step, so the branch replaces it rather than dropping it.
             */
            debrief: ["One last thing: Integrations."],
          }
        : step;
  // ⚠️ FROM `copy`, NOT `step` — see the landing branch above.
  const { debrief } = copy;

  /**
   * The prose that follows the list: the explanation, then the instruction.
   *
   * ⚠️ IT IS TYPED, NOT PLACED, AND IT IS USUALLY THE LONGEST PART OF THE STEP.
   * These two used to render as plain paragraphs the moment the first line
   * finished, so the sentence that actually tells the owner what to do — "Open
   * Brand and check what I have on you" — arrived before Blot had finished
   * explaining why. Reading them out of `copy` matters: the unlock step nulls its
   * own cta once the gate is off.
   */
  const tail = [...(copy.after || []), ...(copy.cta ? [copy.cta] : [])];
  const hasList = Boolean(bullets?.length || ranked?.length || copy.campaignItems?.length);
  const advance = (from) =>
    setStage(nextRevealStage(from, { hasList, hasTail: tail.length > 0 }));

  const showList = stage !== "lines";
  const showTail = stage === "tail" || stage === "done";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
      className="py-2"
    >
      <TypewriterLines
        lines={copy.lines}
        animate={animate}
        onDone={() => advance("lines")}
        className={LINE}
      />

      {/* ⚠️ THE LIST ARRIVES A ROW AT A TIME, NOT A CHARACTER AT A TIME. A bullet
          glyph and an indent assembling themselves letter by letter read as a
          rendering fault; a row at a time is how a list gets written. See
          TutorialBullets. */}
      {showList && (
        <>
          {bullets && (
            <TutorialBullets items={bullets} animate={animate} onDone={() => advance("bullets")} />
          )}

          {ranked && <TutorialRankedList items={ranked} />}

          {/* Only the campaigns step sets these — their own campaign names, read
              back to them. See TutorialCampaignList. */}
          {copy.campaignItems && (
            <TutorialCampaignList items={copy.campaignItems} moreLabel={copy.moreLabel} />
          )}

          {/* A list with no bullets (ranked, or campaign names) has nothing to
              report its own arrival, so the chain would stop here. */}
          {!bullets && <AdvanceOnMount onDone={() => advance("bullets")} />}
        </>
      )}

      {showTail && tail.length > 0 && (
        <TypewriterLines
          lines={tail}
          animate={animate}
          onDone={() => advance("tail")}
          className={LINE}
        />
      )}

      {typed && (
        <>
          {card?.kind === "action" && <TutorialActionCard stepId={stepId} card={card} />}
          {card?.kind === "unlock" && <TutorialUnlockCard />}
          {card?.kind === "connect" && <TutorialConnectCard card={card} />}
          {card?.kind === "task" && (
            <div className="mt-2">
              <TutorialTaskRow
                task={card.task}
                /**
                 * ⚠️ THE COUNT IS ON THE ROW BECAUSE THE STEP IS THE ONLY ONE
                 * THAT CAN BE PARTLY DONE. Two of three products configured
                 * looks identical to none from the outside, so the row said
                 * "Add price, margin, and type to every product" and simply refused to
                 * tick, with nothing on screen saying how far off they were.
                 */
                label={
                  card.completedBy === "signal" && signals?.productDetailsTotal > 1
                    ? `${card.label} (${signals.productDetailsDone || 0} of ${signals.productDetailsTotal} done)`
                    : card.label
                }
                feature={card.feature}
                // Signal-driven rows read their state from the same place
                // isStepDone does, so the row and the walkthrough agree.
                done={card.completedBy === "signal" ? Boolean(signals?.hasProductDetails) : undefined}
                // Only the signal-driven row can be waiting on something the
                // owner has already done. See recheckingProducts.
                busy={card.completedBy === "signal" && recheckingProducts}
                // ⚠️ THE AUDIT ID, SO THE ROW OPENS THE READ THAT JUST RAN. Without
                // it the panel opens on whatever it was last showing, which for a
                // brand-new account is an empty analyzer form — and the sentence
                // above it says "here is my read".
                panelData={card.feature === "landing" && signals?.auditId ? { auditId: signals.auditId } : undefined}
              />
            </div>
          )}
          {/* The Creatives step. Three rows across two panels — Competitor ads is
              the `research` panel rendered as the third Creatives tab, which is
              why the feature ids differ. See CreativesTabs.

              ⚠️ EACH ROW'S DEBRIEF SITS DIRECTLY UNDER THAT ROW, and the rows
              that are still to do stay below it. Opening My creatives should be
              answered where the owner is looking, not by the whole step
              collapsing into a paragraph about all three. Rows keep their script
              order rather than floating done ones to the top, because the debrief
              names the next one to click and reordering under someone mid-read is
              worse than a tick out of sequence. */}
          {card?.kind === "tasks" && (
            <div className="mt-2 flex flex-col gap-1.5">
              {card.tasks.map((t) => (
                <div key={t.task} className="flex flex-col">
                  <TutorialTaskRow
                    task={t.task}
                    label={t.label}
                    feature={t.feature}
                    panelData={t.feature === "assets" ? { tab: t.task.replace("creatives_", "") } : undefined}
                  />
                  {t.debrief && progress?.done?.[t.task] && (
                    <div className="pl-1 pt-2.5">
                      <TypewriterLines
                        lines={t.debrief}
                        animate={debriefAnimates}
                        onDone={() => markTyped(t.task)}
                        className={LINE}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ⚠️ AFTER THE CARD, NOT BEFORE IT. The step's own debrief answers the
              thing the owner just opened, so it belongs below the row they
              clicked — the next step's opening line then reads as the handoff it
              is, rather than as an interruption while they study a panel. */}
          {debrief && stepDone && (
            <div className="mt-3">
              <TypewriterLines
                lines={debrief}
                animate={debriefAnimates}
                onDone={() => markTyped("step")}
                className={LINE}
              />
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}
