"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { TUTORIAL_SCRIPT, TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { TUTORIAL_STEPS, advanceRevealStage, isStepWorkDone } from "@/lib/tutorial/tutorialSteps";
import { useTutorial } from "@/contexts/TutorialContext";
import TutorialActionCard from "./TutorialActionCard";
import TutorialBullets from "./TutorialBullets";
import TutorialConnectCard from "./TutorialConnectCard";
import TutorialContinueRow from "./TutorialContinueRow";
import TutorialRankedList from "./TutorialRankedList";
import TutorialSpeaker from "./TutorialSpeaker";
import TutorialTaskRow from "./TutorialTaskRow";
import TutorialUnlockCard from "./TutorialUnlockCard";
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
  const { signals, active, progress, recheckingProducts, jobFailures } = useTutorial();

  /**
   * The scrape started at step one and this step is third, so for most owners it
   * is STILL RUNNING when they get here.
   *
   * ⚠️ "STILL WORKING" AND "FOUND NOTHING" ARE DIFFERENT ANSWERS AND LOOK
   * IDENTICAL FROM `hasProducts` ALONE. Before this branch existed the waiting
   * state borrowed the empty-scrape copy, so an owner whose read was thirty
   * seconds from landing was told it had failed and sent off to type a product in
   * by hand. The failure is recorded separately (jobFailures), so the honest test
   * for "working" is: started, nothing yet, and nothing has gone wrong.
   *
   * ⚠️ IT IS COMPUTED ABOVE THE STATE BECAUSE IT DECIDES WHICH BLOCK THIS IS, not
   * merely what it says. The waiting block has no list, no closing line and no
   * card; the answered one has all three. See the reveal reset below.
   */
  const scrapeRunning =
    stepId === "products"
    && !signals?.hasProducts
    && Boolean(progress?.done?.site_scan)
    && !progress?.skipped?.site_scan
    && !jobFailures?.products;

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
  /**
   * ⚠️ IT CARRIES WHICH BLOCK IT IS MEASURING, BECAUSE ONE STEP CAN BE TWO. The
   * products step is rewritten under the reader the moment the scrape answers: a
   * waiting line and a spinner become four paragraphs, a list, a closing line and
   * two rows. Carrying the old reveal into the new copy meant the card arrived
   * FIRST, with three parts of the block typing themselves out underneath it —
   * the exact pile-up the staged reveal exists to prevent. A rewritten block
   * starts its reveal again.
   */
  const revealOf = scrapeRunning ? "waiting" : "answered";
  const openingStage = animate ? "lines" : "done";
  const [reveal, setReveal] = useState(() => ({ of: revealOf, stage: openingStage }));
  // Set during render rather than in an effect: an effect runs after paint, so
  // the card would flash on screen for a frame before the new reveal hid it.
  if (reveal.of !== revealOf) setReveal({ of: revealOf, stage: openingStage });
  const stage = reveal.of === revealOf ? reveal.stage : openingStage;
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
  /**
   * ⚠️ ONCE THE WAITING LINE HAS BEEN SHOWN IT STAYS, which is the owner's
   * explicit call and the same rule /start's transcript follows. Swapping it for
   * the finished copy deletes a sentence the reader has already read, mid-scroll,
   * the instant it stops being true. A record of what happened does not edit
   * itself.
   *
   * ⚠️ A REF, NOT A WRITE. It only has to survive this mount: an owner who
   * reloads after the products land never waited as far as this session is
   * concerned, and showing them "still pulling" over a full panel would be the
   * same lie in the other direction. Persisting it would cost a new done key and
   * a round trip to remember something nobody needs remembered.
   */
  const sawWaitingRef = useRef(false);
  const doneAtMountRef = useRef(null);
  /**
   * ⚠️ WORK DONE, NOT STEP DONE, AND THE DIFFERENCE IS WHAT LETS THE PAUSE WORK.
   * A step with a continue gate is not "done" until the button is pressed, but
   * its debrief has to be on screen BEFORE that — the whole point of the pause is
   * giving somebody time to read the thing the debrief is about. So everything
   * this block renders keys off the work, and only the walkthrough's own sense of
   * where the owner is keys off the release. See isStepWorkDone.
   */
  const stepDone = step
    ? isStepWorkDone(TUTORIAL_STEPS.find((s) => s.id === stepId) || { id: stepId }, progress, signals)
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
  if (scrapeRunning) sawWaitingRef.current = true;


  const copy =
    scrapeRunning
      ? {
          ...step,
          // ⚠️ FROM THE SCRIPT, NOT INLINE. It is the only thing on screen for up
          // to a minute on the step reached soonest, so it is product copy.
          lines: step.waiting,
          // Nothing to show and nothing to do while it runs. A row saying "Add
          // price, margin and type" over an empty panel is an instruction nobody
          // can follow, and the bullets explaining those fields are answering a
          // question the owner has not been asked yet.
          bullets: null,
          after: null,
          card: null,
        }
      // The wait happened and then ended, so the transcript carries both.
      : stepId === "products" && sawWaitingRef.current && signals?.hasProducts
      ? { ...step, lines: [...(step.waiting || []), ...step.lines] }
      : stepId === "products" && !signals?.hasProducts
      ? {
          ...step,
          /**
           * ⚠️ THIS BRANCH HAS TO TEACH, NOT APOLOGISE. With nothing pulled the
           * owner is looking at an empty panel, and the step will not advance
           * until a product exists (see isStepWorkDone) — so telling them the
           * scrape failed and leaving them there is a dead end. Seen live on
           * nintendo.com, which answers no storefront API and has no crawlable
           * product links: a real site, a real empty result, not an error.
           *
           * ⚠️ IT ASKS FOR ONE, AND SAYS SO. "Add your products" in front of
           * somebody who has just been told the automatic way failed reads as a
           * chore of unknown size. One is enough to finish the walkthrough and
           * enough to build an ad from.
           *
           * ⚠️ AND IT ASKS FOR AN IMAGE, which the scraped path supplies for free
           * and the manual path does not. Every ad Blot generates is built from
           * the product picture, so a hand-added product with no image is one the
           * creative half of this product cannot do anything with.
           */
          lines: [
            "I couldn't pull any products off your site. That happens with some stores.",
            "No problem. Let's add one by hand for now, just to test.",
            "Open Products and click Add product. Give it a name, a price and a link.",
            "Add an image too. I use your product image to generate ads.",
          ],
          /**
           * ⚠️ THE FIRST ROW IS RELABELLED, AND THAT IS THE HALF THAT WAS
           * ACTUALLY BROKEN. It says "View your products" — correct after a scrape
           * that worked, and meaningless in front of an empty panel, which is why
           * it read as a missing instruction rather than a wrong one. The rows
           * themselves were always rendered.
           */
          card: {
            ...step.card,
            tasks: step.card.tasks.map((t, i) => (
              i === 0 ? { ...t, label: "Open Products and add one" } : t
            )),
          },
        }
      /**
       * ⚠️ SKIPPING META IS A REAL OUTCOME WITH REAL CONSEQUENCES, and the copy
       * has to name them rather than congratulate somebody for a connection they
       * did not make. Ads and campaigns still work; managing live campaigns does
       * not.
       */
      : stepId === "meta" && progress?.skipped?.meta
        ? { ...step, debrief: step.skippedDebrief }
      : stepId === "unlock" && !active
        ? { ...step, cta: null }
      : stepId === "landing" && !signals?.hasFullAudit
        ? {
            ...step,
            // The row still opens the panel, so the copy points at running one
            // rather than treating the failure as the end of the road.
            lines: [
              "I couldn't read your landing page.",
              "You can run it yourself from Landing page. Paste the URL and I'll rate it.",
              "I also read the page on my own every time you build a campaign.",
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
  /**
   * ⚠️ EVERY ONE OF THESE COMES OFF `copy`, NEVER `step`, AND THAT USED TO BE
   * ONLY HALF TRUE. `bullets`, `ranked` and `card` were destructured from the raw
   * step ABOVE the branches, so a branch could rewrite the prose but was silently
   * unable to touch the list or the card. The products step is where that
   * mattered: while the scrape is still running it nulls its bullets, and reading
   * them off `step` drew the price-and-margin list over an empty panel anyway.
   */
  /**
   * ⚠️ THE GREETING IS ASSEMBLED HERE BECAUSE THE NAME IS ACCOUNT DATA. The copy
   * file holds the rest of the sentence and this puts a name on the front of it:
   * their first name, else the business name, else a plain hello. Email signups
   * never supply a first name, so the nameless branch is a large minority rather
   * than an edge case, and "Hi , welcome" would be the first thing they ever read.
   */
  const greeting = signals?.firstName || signals?.businessName;
  const lines =
    stepId === "site_scan" && copy.lines?.length
      ? [
        /**
         * ⚠️ THE STORED LINE STARTS LOWERCASE BECAUSE IT IS THE BACK HALF OF A
         * SENTENCE. With a name it reads "Hi Austin. without one the first letter has to be raised or the
         * whole walkthrough opens on a lowercase w. An earlier version prefixed
         * "Welcome, and " instead and produced "Welcome, and welcome to the new
         * age of advertising" for every account with no first name on file,
         * which is most of the ones that signed up by email.
         */
        greeting
          ? `Hi ${greeting}, ${copy.lines[0]}`
          : copy.lines[0].charAt(0).toUpperCase() + copy.lines[0].slice(1),
        ...copy.lines.slice(1),
      ]
      : copy.lines;

  const { bullets, ranked, card, debrief } = copy;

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
  const hasList = Boolean(bullets?.length || ranked?.length || false);
  /**
   * ⚠️ FORWARD ONLY, AND IT READS THE STAGE IT IS MOVING FROM RATHER THAN CLOSING
   * OVER IT. A late report from a part that mounted already-settled used to drag
   * a finished block backwards and strand it there. See advanceRevealStage.
   */
  const advance = (from) =>
    setReveal((prev) => ({
      of: revealOf,
      stage: advanceRevealStage(
        prev.of === revealOf ? prev.stage : openingStage,
        from,
        { hasList, hasTail: tail.length > 0 },
      ),
    }));

  /**
   * Everything a task row needs, whether it is the step's only row or one of
   * several.
   *
   * ⚠️ THE TWO BRANCHES USED TO DISAGREE AND THAT IS WHY THIS EXISTS. The single
   * row honoured `completedBy: "signal"`, the progress count and the recheck
   * spinner; the multi-row branch honoured none of them, because when it was
   * written the only multi-row step was Creatives and every one of its rows ticks
   * on a click. The moment Products grew a second row, its signal-driven row
   * would have silently gone back to ticking on the panel opening.
   *
   * @param {{task: string, label: string, feature?: string, completedBy?: string}} row
   */
  const rowProps = (row) => ({
    task: row.task,
    /**
     * ⚠️ THE COUNT IS ON THE ROW BECAUSE THIS IS THE ONLY STEP THAT CAN BE PARTLY
     * DONE. Two of three products configured looks identical to none from the
     * outside, so the row said "Add price, margin and type to every product" and
     * simply refused to tick, with nothing on screen saying how far off they were.
     */
    label:
      row.completedBy === "signal" && signals?.productDetailsTotal > 1
        ? `${row.label} (${signals.productDetailsDone || 0} of ${signals.productDetailsTotal} done)`
        : row.label,
    feature: row.feature,
    // Signal-driven rows read their state from the same place isStepWorkDone
    // does, so the row and the walkthrough agree.
    done: row.completedBy === "signal" ? Boolean(signals?.hasProductDetails) : undefined,
    // Only a signal-driven row can be waiting on something the owner has already
    // done. See recheckingProducts.
    busy: row.completedBy === "signal" && recheckingProducts,
    /**
     * ⚠️ THE AUDIT ID, SO THE ROW OPENS THE READ THAT JUST RAN. Without it the
     * panel opens on whatever it was last showing, which for a brand-new account
     * is an empty analyzer form. The Creatives rows carry their tab the same way.
     */
    panelData:
      row.feature === "landing" && signals?.auditId
        ? { auditId: signals.auditId }
        : row.feature === "assets"
          ? { tab: row.task.replace("creatives_", "") }
          : undefined,
  });

  const showList = stage !== "lines";
  const showTail = stage === "tail" || stage === "done";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
      className="py-2"
    >
      <TutorialSpeaker>
      <TypewriterLines
        lines={lines}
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

      {/* ⚠️ THE ONLY THING ON SCREEN WHILE THE SCRAPE RUNS, so it has to say the
          work is happening rather than that the step is empty. It replaces the
          card, which is why it sits outside the `typed` gate's card list: there
          is no card to wait for. It disappears the moment products land, because
          `scrapeRunning` stops being true and the real block renders. */}
      {scrapeRunning && typed && (
        <div className="mt-2 flex items-center gap-2 text-[13px] text-slate">
          <span
            aria-hidden="true"
            className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-slate/40 border-t-transparent"
          />
          Reading your site
        </div>
      )}

      {typed && (
        <>
          {card?.kind === "action" && <TutorialActionCard stepId={stepId} card={card} />}
          {/* The three-way pick that ends the walkthrough. See TutorialUnlockCard.
              The answers to it are NOT here — see the note below the speaker. */}
          {card?.kind === "choose" && <TutorialUnlockCard />}
          {card?.kind === "connect" && <TutorialConnectCard card={card} />}
          {card?.kind === "task" && (
            <div className="mt-2">
              <TutorialTaskRow {...rowProps(card)} />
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
                  <TutorialTaskRow {...rowProps(t)} />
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

          {/* ⚠️ AFTER THE DEBRIEF AND GATED ON IT HAVING BEEN SAID. A door that
              appears while Blot is still writing the sentence explaining what the
              owner just opened is a door somebody presses before reading it,
              which is the exact thing this pause was added to prevent. Renders
              nothing on the steps that have no gate. */}
          {stepDone && !busy && <TutorialContinueRow stepId={stepId} />}
        </>
      )}
      </TutorialSpeaker>
      {/* ⚠️ THE ANSWERS TO THE CHOICE ARE NOT HERE, AND THAT IS THE POINT. They
          were rendered under this block, which put them at the TOP of the thread:
          the transcript draws above every message, so picking the second choice
          after twenty turns of real conversation inserted Blot's reply above the
          conversation it was answering. Each answer is a real message row now, so
          it lands at the bottom in its own place. Owner's call 2026-09-10. See
          lib/tutorial/choiceMessage.js and TutorialChoiceMessage. */}
    </motion.div>
  );
}
