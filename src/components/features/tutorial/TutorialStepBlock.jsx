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
 * ⚠️ It keeps the reveal chain from dead-ending. Each stage advances when the
 * part above it finishes, and a list without bullets (the ranked list) has no
 * reveal of its own, so the closing prose would never arrive. An effect, because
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
 * ⚠️ The card waits for the typing to finish. On the two scan steps that button
 * spends money, so it must not appear mid-sentence.
 */
export default function TutorialStepBlock({ stepId, animate = false, onBusyChange }) {
  const { signals, active, progress, recheckingProducts, jobFailures } = useTutorial();

  /**
   * The scrape starts at step one, so for most owners it is still running when
   * they reach this step.
   *
   * ⚠️ "Still working" and "found nothing" look identical from `hasProducts`
   * alone. Failures are recorded separately (jobFailures), so "working" means
   * started, nothing yet, and no failure.
   *
   * Computed above the state because it decides which block this is. The waiting
   * block has no list, closing line, or card. See the reveal reset below.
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
   * "lines" → "bullets" → "tail" → "done", skipping whatever a step does not
   * have. Steps already on screen at mount start at "done", so a reload does not
   * retype the walkthrough.
   *
   * ⚠️ It records which block it is measuring, because the products step is
   * rewritten when the scrape answers. A rewritten block starts its reveal again,
   * otherwise the card would land before the new copy types out.
   */
  const revealOf = scrapeRunning ? "waiting" : "answered";
  const openingStage = animate ? "lines" : "done";
  const [reveal, setReveal] = useState(() => ({ of: revealOf, stage: openingStage }));
  // Set during render rather than in an effect: an effect runs after paint, so
  // the card would flash on screen for a frame before the new reveal hid it.
  if (reveal.of !== revealOf) setReveal({ of: revealOf, stage: openingStage });
  const stage = reveal.of === revealOf ? reveal.stage : openingStage;
  // The card waits for the whole block, not just the first paragraph.
  const typed = stage === "done";
  const step = TUTORIAL_SCRIPT[stepId];

  /**
   * sawWaitingRef: once the waiting line has been shown it stays in the
   * transcript, above the finished copy. A ref, not a write, because an owner who
   * reloads after products land never waited in this session.
   *
   * doneAtMountRef: whether this step was already finished when the transcript
   * first settled. A debrief just earned types out, one seen on a later reload
   * does not. Captured once, since it cannot be answered after the fact.
   */
  const sawWaitingRef = useRef(false);
  const doneAtMountRef = useRef(null);
  /**
   * ⚠️ Work done, not step done. A step with a continue gate is not done until
   * the button is pressed, but its debrief must show before that so the owner can
   * read it. See isStepWorkDone.
   */
  const stepDone = step
    ? isStepWorkDone(TUTORIAL_STEPS.find((s) => s.id === stepId) || { id: stepId }, progress, signals)
    : false;
  if (doneAtMountRef.current === null && progress) doneAtMountRef.current = stepDone;
  const debriefAnimates = doneAtMountRef.current === false;

  /**
   * Which debriefs are on screen and still owe the reader their text.
   *
   * ⚠️ Completing a step reveals the next one and this step's debrief together.
   * Reporting busy until the debriefs finish holds the next block back, so the
   * two do not type at once.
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
   * ⚠️ A layout effect, not an effect. The transcript drops any block after a busy
   * one, so reporting after paint would flash the next step for a frame.
   */
  useLayoutEffect(() => {
    onBusyChange?.(stepId, busy);
  }, [stepId, busy, onBusyChange]);

  // Nothing left on screen should claim a turn in the queue.
  useEffect(() => () => onBusyChange?.(stepId, false), [stepId, onBusyChange]);

  if (!step) return null;

  /**
   * The products and landing steps rewrite their copy when the background read
   * found nothing, so the script never describes results that do not exist.
   *
   * ⚠️ Each branch replaces the whole `lines` array. Never index into the script's
   * copy here, since its length changes with copy edits.
   */
  if (scrapeRunning) sawWaitingRef.current = true;


  const copy =
    scrapeRunning
      ? {
          ...step,
          // From the script, since it can be on screen for up to a minute.
          lines: step.waiting,
          // Nothing to show and nothing to do while it runs.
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
           * ⚠️ This branch has to teach the manual path. The step will not advance
           * until a product exists (see isStepWorkDone), so an apology alone is a
           * dead end. It asks for one product, and for an image, because ads are
           * generated from the product picture and the manual path does not supply one.
           */
          lines: [
            "I couldn't pull any products off your site. That happens with some stores.",
            "No problem. Let's add one by hand for now, just to test.",
            "Open Products and click Add product. Give it a name, a price and a link.",
            "Add an image too. I use your product image to generate ads.",
          ],
          // The first row's "View your products" label means nothing over an
          // empty panel, so it is relabelled.
          card: {
            ...step.card,
            tasks: step.card.tasks.map((t, i) => (
              i === 0 ? { ...t, label: "Open Products and add one" } : t
            )),
          },
        }
      // A skipped Meta step gets a debrief that names what still works and what
      // does not, instead of congratulating a connection that was never made.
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
             * ⚠️ The debrief branches with the lines, since the written one talks
             * about a read that never happened. It is replaced rather than dropped
             * because the debrief is the hand-off to the next step.
             */
            debrief: ["One last thing: Integrations."],
          }
        : step;
  /**
   * ⚠️ Everything below reads off `copy`, never `step`, so the branches above can
   * rewrite the list and the card as well as the prose.
   */
  /**
   * The greeting name is account data, so it is prefixed here: first name, else
   * business name, else no name. Email signups have no first name, so the
   * nameless branch is common.
   */
  const greeting = signals?.firstName || signals?.businessName;
  const lines =
    stepId === "site_scan" && copy.lines?.length
      ? [
        // The stored line starts lowercase because it follows "Hi {name}, ".
        // Without a name its first letter is raised.
        greeting
          ? `Hi ${greeting}, ${copy.lines[0]}`
          : copy.lines[0].charAt(0).toUpperCase() + copy.lines[0].slice(1),
        ...copy.lines.slice(1),
      ]
      : copy.lines;

  const { bullets, ranked, card, debrief } = copy;

  /** The prose that follows the list, typed after it: the explanation, then the instruction. */
  const tail = [...(copy.after || []), ...(copy.cta ? [copy.cta] : [])];
  const hasList = Boolean(bullets?.length || ranked?.length || false);
  /**
   * ⚠️ Forward only, and it reads the current stage from state rather than a
   * closure, so a late report cannot drag a finished block backwards. See
   * advanceRevealStage.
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
   * several. Both branches use it so signal-driven rows behave the same in each.
   *
   * @param {{task: string, label: string, feature?: string, completedBy?: string}} row
   */
  const rowProps = (row) => ({
    task: row.task,
    // A signal-driven row can be partly done, so it shows how many products are
    // configured.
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
    // The audit id opens the read that just ran instead of an empty analyzer
    // form. The Creatives rows carry their tab the same way.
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

      {/* The list arrives a row at a time, not a character at a time. See
          TutorialBullets. */}
      {showList && (
        <>
          {bullets && (
            <TutorialBullets items={bullets} animate={animate} onDone={() => advance("bullets")} />
          )}

          {ranked && <TutorialRankedList items={ranked} />}

          {/* A list with no bullets has nothing to report its own arrival, so the
              chain would stop here. */}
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

      {/* Stands in for the card while the scrape runs, and disappears when
          products land and `scrapeRunning` turns false. */}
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
              The answers to it are not here, see the note below the speaker. */}
          {card?.kind === "choose" && <TutorialUnlockCard />}
          {card?.kind === "connect" && <TutorialConnectCard card={card} />}
          {card?.kind === "task" && (
            <div className="mt-2">
              <TutorialTaskRow {...rowProps(card)} />
            </div>
          )}
          {/* Multi-row steps. Each row's debrief sits directly under that row.
              Rows keep script order rather than floating done ones to the top,
              because a debrief names the next row to click. */}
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

          {/* After the card. The debrief answers what the owner just opened, so it
              sits below the row they clicked. */}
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

          {/* ⚠️ Gated on the debrief having finished typing, so the owner reads it
              before the continue button appears. Renders nothing on steps with no
              gate. */}
          {stepDone && !busy && <TutorialContinueRow stepId={stepId} />}
        </>
      )}
      </TutorialSpeaker>
      {/* ⚠️ The answers to the choice do not render here. The transcript draws
          above every message, so each answer is its own message row at the
          bottom of the thread. See lib/tutorial/choiceMessage.js and
          TutorialChoiceMessage. */}
    </motion.div>
  );
}
