import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { TUTORIAL_STEP_IDS, currentStepId, STEP_CONTINUE } from "../tutorialSteps";
import {
  TUTORIAL_SCRIPT,
  TUTORIAL_TASKS,
  TUTORIAL_FINALE,
  CHOICE_CLOSING,
  TASKS_DONE_LABEL,
} from "../tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * The walkthrough end to end, against the path it is supposed to follow.
 *
 * ⚠️ THE BUG THIS EXISTS FOR: connecting Meta dropped the owner into a tour of
 * the Campaigns panel. The opening was rewritten and the ending was not, so the
 * new profile setup handed straight back to the old panel tour and nothing
 * failed anywhere. A step list is the kind of thing that is only wrong when you
 * walk it.
 */
describe("the whole path", () => {
  it("is greet, brand, products, Meta, choose", () => {
    expect(TUTORIAL_STEP_IDS).toEqual([
      "site_scan",
      "brand",
      "products",
      "meta",
      "choose",
    ]);
  });

  /**
   * ⚠️ THE PANEL TOUR IS GONE AND MUST NOT COME BACK BY ACCIDENT. `campaigns` and
   * `creatives` walked the owner through screens; the last step asks what they
   * want to do instead. `unlock` was a step whose only content was "click the
   * composer", which the choice now does.
   */
  it("tours no panels at the end", () => {
    for (const gone of ["campaigns", "creatives", "unlock", "rail_hover", "product_details"]) {
      expect(TUTORIAL_STEP_IDS, gone).not.toContain(gone);
      expect(TUTORIAL_SCRIPT[gone], `${gone} copy`).toBeUndefined();
    }
  });

  /**
   * ⚠️ META HANDS TO THE CHOICE, NOT TO A PANEL. This is the exact seam that was
   * reported: after connecting, the next thing said was "Meta is connected, I can
   * see your ad account now" followed by a tour of Campaigns.
   */
  it("asks what to try first straight after Meta", () => {
    expect(TUTORIAL_STEP_IDS.indexOf("choose"))
      .toBe(TUTORIAL_STEP_IDS.indexOf("meta") + 1);
    expect(TUTORIAL_SCRIPT.choose.lines.join(" ")).toMatch(/what do you want to try first/i);
  });
});

describe("the choice that ends it", () => {
  it("offers exactly the three things the owner came for", () => {
    expect(TUTORIAL_TASKS.map((t) => t.choice)).toEqual([
      "Create an ad",
      "Create a campaign",
      "Analyze a campaign",
    ]);
  });

  /**
   * ⚠️ PICKING IS WHAT UNLOCKS, AND THE WALKTHROUGH MUST HOLD UNTIL IT HAPPENS.
   * The card is the last step's card, so a pick finishes the step, which ends the
   * tour, which opens the chat and fires the confetti.
   */
  it("holds the walkthrough until something is picked", () => {
    const done = { started_at: "x", done: {}, skipped: {} };
    const everything = {
      hasProducts: true, hasProductDetails: true, metaConnected: true,
    };
    const walked = {
      ...done,
      done: Object.fromEntries(
        ["site_scan", "brand", "brand_continue", "products", "meta"].map((k) => [k, true]),
      ),
    };
    expect(currentStepId(walked, { ...everything, anyTaskChosen: false })).toBe("choose");
    expect(currentStepId(walked, { ...everything, anyTaskChosen: true })).toBeNull();
  });

  /**
   * ⚠️ EVERY CHOICE IS OFFERED EVEN WHEN THE ACCOUNT CANNOT DO IT. Analysis needs
   * Meta and a campaign, and an owner who skipped Meta still has to be told why
   * it is not available. A silently missing third option leaves them wondering
   * what it was, so the picker shows all three and the guidance explains.
   */
  it("shows all three in the picker, not the filtered set", () => {
    const src = read("components/features/tutorial/TutorialUnlockCard.jsx");
    expect(src).toContain("const all = TUTORIAL_TASKS;");
    // The call, not the word: the comment above it explains why it is not used.
    expect(src).not.toMatch(/useTutorialTasks\(/);
  });

  it("answers analysis three different ways", () => {
    const g = TUTORIAL_TASKS.find((t) => t.id === "analyze_campaign").guidance;
    expect(g.noMeta.join(" ")).toMatch(/skipped meta/i);
    expect(g.noCampaigns.join(" ")).toMatch(/no campaigns were detected/i);
    expect(g.opening.join(" ")).toMatch(/detected a few campaigns/i);
  });

  /**
   * ⚠️ THE CLOSING LINE NAMES WHAT IS LEFT AND IS BUILT, NOT WRITTEN. "Try
   * creating or analyzing a campaign" is wrong the moment one of those is done,
   * and a tour pointing at finished work is not reading its own checklist.
   */
  it("closes by naming only what is still untried", () => {
    expect(CHOICE_CLOSING.remaining(["create a campaign"])).toContain("create a campaign");
    expect(CHOICE_CLOSING.remaining(["a", "b"])).toContain("a or b");
    expect(CHOICE_CLOSING.remaining([])).not.toMatch(/try /i);
  });

  /** Every branch ends on a boxed instruction, which is the thing to act on. */
  it("gives every choice something to actually try", () => {
    for (const task of TUTORIAL_TASKS) {
      expect(task.guidance?.tryThis?.length, task.id).toBeGreaterThan(0);
    }
  });

  /**
   * ⚠️ THE "@" IS THE ONE MECHANIC MOST LIKELY TO BE MISSED. Tagging the product
   * is what makes the answer about their catalogue rather than a noun they typed,
   * so the box picks the character out rather than burying it in a sentence.
   */
  it("teaches the product tag on both generation choices", () => {
    for (const id of ["copy_ad", "draft_campaign"]) {
      const task = TUTORIAL_TASKS.find((t) => t.id === id);
      expect(task.guidance.tryThis.join(" "), id).toContain("@");
    }
    expect(read("components/features/tutorial/TutorialTryThis.jsx")).toMatch(/split\(\/\(@\)\//);
  });
});

describe("the ending", () => {
  /**
   * ⚠️ THREE SEPARATE MOMENTS AND THEY MUST NOT COLLAPSE. Confetti fires on the
   * FIRST pick, when the gate comes off. The third tick puts a button in the
   * dock's heading. The congratulations and the banner fire when that button is
   * pressed. Keying the ending off `completed` would congratulate somebody two
   * thirds of the way through, above two untried tasks; keying it off the third
   * tick drops it on top of whatever they were reading.
   */
  it("waits to be asked before saying the tour is done", () => {
    const src = read("components/features/tutorial/TutorialTranscript.jsx");
    expect(src).toMatch(/<TutorialCompleteOverlay show=\{finaleShown\} \/>/);
    // The confetti still belongs to the unlock, which is earlier.
    expect(src).toMatch(/\{justUnlocked && <Confetti \/>\}/);
  });

  /**
   * ⚠️ THE CLOSING WORD IS A MESSAGE ROW, FOR THE SAME REASON THE ANSWERS ARE. It
   * rendered inside the transcript, which draws ABOVE every message — so pressing
   * "Complete" after a real conversation wrote the congratulations at the TOP of
   * the thread, out of sight, and the button looked dead. Owner's report
   * 2026-09-10.
   */
  it("puts the closing word at the bottom of the thread, not the top", () => {
    const src = read("components/features/tutorial/TutorialTranscript.jsx");
    expect(src).not.toMatch(/<TutorialOutro \/>/);
    expect(src).not.toMatch(/import TutorialOutro/);
    // Pressing the button writes it the same way a pick writes an answer.
    const ctx = read("contexts/TutorialContext.jsx");
    expect(ctx).toMatch(/sayInThread\(FINALE_CHOICE_ID\)/);
    // And it still flips the flag the dock and the rail read.
    expect(ctx).toMatch(/setFinaleShown\(true\)/);
    // The row renders through the same one renderer.
    expect(read("components/features/tutorial/TutorialChoiceMessage.jsx"))
      .toMatch(/if \(task\.isFinale\) return <TutorialOutro \/>;/);
  });

  /**
   * ⚠️ THE DOCK STAYS PUT NOW. It used to unmount on the third tick, taking the
   * record of what had been done with it, at the same moment the summary of it
   * arrived. The heading grows a button instead.
   */
  it("keeps the dock and offers the closing word in its heading", () => {
    const src = read("components/features/tutorial/TutorialTasksDock.jsx");
    expect(src).not.toMatch(/\{!allDone && visible\.length/);
    expect(src).toMatch(/\{allDone && \(/);
    expect(src).toMatch(/onClick=\{showFinale\}/);
    expect(src).toMatch(/disabled=\{finaleShown\}/);
  });

  /**
   * ⚠️ THE DOCK LEAVES ON THE PRESS, NOT ON THE THIRD TICK, and that difference
   * is the whole reason it was made to stay in the first place. Going when the
   * last row ticked took the record of what the owner had done out from under
   * them at the same moment the summary of it arrived. Going when they ask for
   * the ending is the list getting out of the way of the thing they asked for.
   */
  it("takes the suggestions away when the ending is asked for", () => {
    expect(read("components/features/tutorial/TutorialTasksDock.jsx"))
      .toMatch(/\{visible\.length > 0 && !finaleShown && \(/);
  });

  /**
   * ⚠️ THE LAST THING BLOT SAYS TYPES LIKE EVERY OTHER THING BLOT SAYS. It used
   * to paste — seven elements in one commit — which after a walkthrough where
   * every sentence wrote itself out reads as the animation breaking on the final
   * screen. Owner's call 2026-09-10.
   */
  it("writes the closing word out rather than pasting it", () => {
    const src = read("components/features/tutorial/TutorialOutro.jsx");
    expect(src).toMatch(/<TypewriterLines/);
    // The opening line, then the rest, then the tips and the button.
    expect(src).toMatch(/setStage\("rest"\)/);
    expect(src).toMatch(/setStage\("tail"\)/);
    // And it follows itself down the page, the same way a choice answer does.
    expect(src).toMatch(/useCallback\(followChat, \[\]\)/);
  });

  /**
   * ⚠️ NO EMPTY LINE AT THE END OF THE COPY. A blank string renders as an empty
   * paragraph and as a pause in the typewriter, both of which read as the ending
   * breaking off mid-thought. Spacing is the component's job.
   */
  it("carries no blank lines", () => {
    expect(TUTORIAL_FINALE.lines.every((l) => l.trim())).toBe(true);
  });

  /** The heading says "tips", so there has to be more than one. */
  it("shows every tip, not just the first", () => {
    expect(TUTORIAL_FINALE.tipTitle).toMatch(/tips/i);
    expect(TUTORIAL_FINALE.tips.length).toBeGreaterThan(1);
    expect(TUTORIAL_FINALE.tips.join(" ")).toMatch(/creatives menu/i);
    expect(read("components/features/tutorial/TutorialOutro.jsx"))
      .toMatch(/TUTORIAL_FINALE\.tips\.map/);
  });

  /**
   * ⚠️ THE BOX ARRIVES WHOLE. A bordered card assembling itself letter by letter
   * reads as a rendering fault — the same call TutorialBullets makes about rows.
   */
  it("does not type the tip card itself", () => {
    const src = read("components/features/tutorial/TutorialOutro.jsx");
    expect(src).toMatch(/\{stage === "tail" && \(/);
    expect(src).toMatch(/<ul className="mt-2/);
  });

  /**
   * ⚠️ ONE WORD, AND A VERB. "Completed tasks" named the list it sat in — which
   * the heading beside it already does — so it read as a status on the rows
   * rather than as the button that ends the tour. Owner's call 2026-09-10.
   */
  it("asks for the press in one word", () => {
    expect(TASKS_DONE_LABEL).toBe("Complete");
  });

  /**
   * ⚠️ THE WALKTHROUGH'S OWN SIGNAL, NOT A SECOND ONE INVENTED FOR THIS BUTTON.
   * The same ring lights every row the tour is waiting on, so a different flash
   * here would be a new thing to learn at the very end of learning things.
   */
  it("flashes with the ring every other waiting target uses", () => {
    const src = read("components/features/tutorial/TutorialTasksDock.jsx");
    expect(src).toMatch(/\{!finaleShown && <span className="tutorial-glow-ring"/);
    // The ring takes `border-radius: inherit`, so the positioned parent needs one.
    expect(src).toMatch(/<div className="relative shrink-0 rounded-md">/);
    /**
     * ⚠️ AN OPAQUE FILL, OR THE RING WASHES THE LABEL INSTEAD OF HALOING IT. It
     * paints across its whole box, which is why the button is solid plum rather
     * than the plum/10 tint it started as.
     */
    expect(src).toMatch(/bg-plum text-on-plum/);
    expect(src).not.toMatch(/bg-plum\/10/);
  });

  /**
   * ⚠️ THE LAST BEAT IS A PRESS, NOT AN INSTRUCTION TO GO LOOKING. It said "try
   * starting a new chat from the left menu", which asks for one more hunt at the
   * end of a walkthrough whose whole job was showing people where things are.
   * Owner's call 2026-09-10.
   */
  it("ends on a button that starts the new chat itself", () => {
    expect(TUTORIAL_FINALE.cta.label).toMatch(/new chat/i);
    const src = read("components/features/tutorial/TutorialOutro.jsx");
    expect(src).toMatch(/onClick=\{triggerNewChat\}/);
    expect(src).toMatch(/useWorkspace\(\)/);
    // The rail row still glows to meet it, so both doors are open.
    /**
     * ⚠️ THE GLOW FOLLOWS THE CLOSING WORD, NOT THE THIRD TICK. It is the only
     * pointer that instruction gets, and lighting the row before Blot has said
     * "try starting a new chat" is a menu item asking for a click nobody has been
     * asked to make.
     */
    const rail = read("components/features/platform/AppRail/AppRail.jsx");
    expect(rail).toContain("finaleShown");
    expect(rail).not.toContain("allTasksTried");
  });

  /**
   * ⚠️ THE GLOW STOPS WHEN THEY DO THE THING. `finaleShown` is session state that
   * never goes back down, so the ring sat on New chat for the rest of the visit —
   * including inside the fresh chat it had just asked for, where it is a menu row
   * lit for something already done. Owner's report 2026-09-10.
   */
  it("stops glowing once a new chat has started", () => {
    const rail = read("components/features/platform/AppRail/AppRail.jsx");
    // The counter at the moment it lit, compared against the live one.
    expect(rail).toMatch(/litAtRef\.current = newChatSignal/);
    expect(rail).toMatch(/litAtRef\.current === newChatSignal/);
    expect(rail).toMatch(/overlay=\{askingForNewChat \?/);
    /**
     * ⚠️ BOTH DOORS, because the rail row and the button in Blot's last message
     * go through the same trigger — so neither can leave the ring burning.
     */
    expect(read("contexts/WorkspaceContext.jsx"))
      .toMatch(/setNewChatSignal\(\(s\) => s \+ 1\)/);
    expect(read("components/features/tutorial/TutorialOutro.jsx"))
      .toMatch(/onClick=\{triggerNewChat\}/);
  });

  /**
   * ⚠️ THE TRANSCRIPT STAYS IN THE HISTORY. It is derived from progress rather
   * than written to chat_messages, so it replays whenever the owner opens the
   * Welcome tutorial thread again. Nothing may gate it on the tour being
   * unfinished.
   */
  it("keeps replaying after the tutorial is over", () => {
    const src = read("components/features/tutorial/TutorialTranscript.jsx");
    expect(src).toContain("if (!enrolled || !revealed.length) return null;");
    expect(src).not.toMatch(/if \(completed\) return null/);
  });
});

describe("the pauses", () => {
  it("only holds after Brand", () => {
    expect(Object.keys(STEP_CONTINUE)).toEqual(["brand"]);
    expect(STEP_CONTINUE.brand).toBe("Next");
  });
});

/**
 * The suggestion strip above the composer, after the walkthrough.
 */
describe("the suggested things to try", () => {
  /**
   * ⚠️ A ROW IS A PRESS, NOT A DRAWER. Each one used to expand into steps and a
   * prompt button, so the explanation lived in an 11px grey strip competing with
   * the chat it was telling people to use. Clicking now ticks the row and Blot
   * answers in the conversation, where it has room and where it stays.
   */
  it("opens nothing and picks instead", () => {
    const src = read("components/features/tutorial/TutorialTasksDock.jsx");
    expect(src).toMatch(/onClick=\{\(\) => onPick\(task\)\}/);
    // No per-row disclosure state, and no arrow promising one.
    expect(src).not.toMatch(/const \[open, setOpen\] = useState\(false\)/);
    expect(src).not.toMatch(/aria-expanded=\{hasBody/);
  });

  /**
   * ⚠️ THE WHOLE-MENU CHEVRON POINTS THE OTHER WAY. It pointed up when open,
   * which is the convention for "press to collapse" and reads backwards on a
   * strip that opens upward out of the composer.
   */
  it("flips the caret on the menu itself", () => {
    const src = read("components/features/tutorial/TutorialTasksDock.jsx");
    expect(src).toMatch(/\$\{open \? "" : "rotate-180"\}/);
  });

  /**
   * ⚠️ PICKING FROM THE DOCK AND PICKING FROM THE CARD ARE THE SAME ACTION. Both
   * write the task signal, so the guidance appears in the transcript either way
   * and the two surfaces can never disagree about what has been tried.
   */
  it("writes the same signal the picker does", () => {
    expect(read("components/features/tutorial/TutorialTasksDock.jsx"))
      .toMatch(/markTask\(t\.signal\)/);
    expect(read("components/features/tutorial/TutorialUnlockCard.jsx"))
      .toMatch(/markTask\(task\.signal\)/);
  });

  /** The answer arrives the way everything else Blot says does. */
  it("eases the answer in rather than dropping it", () => {
    const src = read("components/features/tutorial/TutorialChoiceSection.jsx");
    expect(src).toMatch(/initial=\{\{ opacity: 0, y: 8 \}\}/);
  });
});

/**
 * What Blot says after a choice is picked. See TutorialChoiceSection.
 */
describe("the answer to a picked choice", () => {
  const section = () => read("components/features/tutorial/TutorialChoiceSection.jsx");

  /**
   * ⚠️ A SECTION, WITH ITS OWN MARK, NOT MORE OF THE PREVIOUS PARAGRAPH. All
   * three answers used to stack into one run of prose inside the choose step's
   * own speaker column, so somebody coming back for the second choice could not
   * tell where its answer began.
   */
  it("opens a new section under its own heading and avatar", () => {
    const src = section();
    expect(src).toMatch(/<hr className="my-4/);
    expect(src).toMatch(/<TutorialSpeaker>/);
    expect(src).toMatch(/\{task\.choice\}/);
  });

  /**
   * ⚠️ THE BUG: PICK THE SECOND CHOICE AFTER TWENTY TURNS OF REAL CHAT AND BLOT'S
   * REPLY APPEARED AT THE TOP OF THE THREAD. The derived transcript renders above
   * every message, so an answer rendered inside it was inserted above the
   * conversation it was answering. A turn that happens DURING a conversation has
   * to be a row in it. Owner's report 2026-09-10.
   */
  it("is a message in the thread, not part of the opening transcript", () => {
    const block = read("components/features/tutorial/TutorialStepBlock.jsx");
    expect(block).not.toMatch(/<TutorialChoiceGuidance/);
    expect(block).not.toMatch(/import TutorialChoiceGuidance/);
    // It renders where every other thing Blot says renders.
    expect(read("components/features/chat/ChatMessage/ChatMessage.jsx"))
      .toMatch(/<TutorialChoiceMessage choiceId=\{choiceId\} messageId=\{message\.id\} \/>/);
  });

  /**
   * ⚠️ ONLY THE MARKER IS STORED, NEVER THE RENDERED BLOCK. A copy edit still has
   * to reach every account mid-walkthrough, which is the whole reason the script
   * is derived — and the full guidance in a row would put a screen of walkthrough
   * prose into the history of every later request.
   */
  it("stores which choice was picked, not the words", () => {
    const lib = read("lib/tutorial/choiceMessage.js");
    expect(lib).toMatch(/export const CHOICE_META_KEY = "tutorial_choice"/);
    const route = read("app/api/tutorial/choice/route.js");
    expect(route).toMatch(/metadata: \{ \[CHOICE_META_KEY\]: task\.id \}/);
    // The rendered block is still built from the script at display time.
    expect(read("components/features/tutorial/TutorialChoiceMessage.jsx"))
      .toMatch(/taskForChoiceId\(choiceId\)/);
  });

  /**
   * ⚠️ TWO SURFACES PICK, AND A ROW CAN BE PRESSED TWICE. The dock above the
   * composer and the card inside the last step write the same signal, so a second
   * row saying the same thing would read as Blot repeating itself.
   */
  it("writes the answer once, however many times it is picked", () => {
    const route = read("app/api/tutorial/choice/route.js");
    expect(route).toMatch(/\.contains\("metadata", \{ \[CHOICE_META_KEY\]: task\.id \}\)/);
    expect(route).toMatch(/already_said/);
  });

  /**
   * ⚠️ AN ALLOWLIST, NOT A STRING. `task` decides what renders, so anything the
   * script does not define must never reach the column — the same rule DONE_KEYS
   * holds for progress.
   */
  it("refuses a choice the script does not define", () => {
    expect(read("app/api/tutorial/choice/route.js")).toMatch(/taskForChoiceId\(body\?\.task\)/);
    expect(read("app/api/tutorial/choice/route.js")).toMatch(/unknown_task/);
  });

  /**
   * ⚠️ THE TICK MUST SURVIVE A FAILED WRITE. The checklist and the gate read the
   * task, not the message, so letting the message write fail the pick would leave
   * the owner pressing a row that refuses to tick.
   */
  it("never lets a failed message write swallow the pick", () => {
    const ctx = read("contexts/TutorialContext.jsx");
    // The tick is written first, and the message is a separate best-effort call.
    expect(ctx).toMatch(/write\(\{ task: signal \}[\s\S]{0,80}?\n\s*const task = taskForSignal\(signal\);/);
    expect(ctx).toMatch(/\} catch \{\n(\s*\/\/.*\n)+\s*\}/);
  });

  /** It writes itself out, the way every other thing Blot says does. */
  it("types rather than pastes, and follows the text down the page", () => {
    const src = section();
    expect(src).toMatch(/<TypewriterLines/);
    expect(src).toMatch(/onProgress=\{follow\}/);
    expect(src).toMatch(/useCallback\(followChat, \[\]\)/);
  });

  /**
   * ⚠️ THE SUGGESTION BOX TRAVELS FIRST, THEN BLOT SPEAKS. Picking the first
   * choice ends the walkthrough, which sends the task list flying from the middle
   * of the transcript up to the composer on a shared layoutId. The answer used to
   * start writing itself during that flight, so two things moved at once.
   */
  /**
   * ⚠️ THE WAIT HAPPENS BEFORE THE ROW IS FETCHED, NOT AFTER IT MOUNTS. It used
   * to mount and render nothing for half a second while the dock flew up to the
   * composer — a gap with a thinking row above it and a blank below. Holding in
   * the write path means the flight is over by the time the row exists.
   */
  it("waits for the dock to land before it starts", () => {
    const ctx = read("contexts/TutorialContext.jsx");
    expect(ctx).toMatch(/const HANDOFF_MS = \d+;/);
    // Longer than the dock's own 0.45s travel, or it starts mid-flight anyway.
    expect(Number(ctx.match(/const HANDOFF_MS = (\d+);/)[1])).toBeGreaterThan(450);
    expect(read("components/features/tutorial/TutorialTasksDock.jsx"))
      .toMatch(/duration: 0\.45/);
    // ⚠️ THE TWO CLOCKS RUN TOGETHER. Both start at the click, so the owner waits
    // whichever is slower rather than the sum of the round trip and the flight.
    expect(ctx).toMatch(/await Promise\.all\(\[/);
    // And the component no longer holds anything back on its own.
    expect(read("components/features/tutorial/TutorialChoiceMessage.jsx"))
      .not.toMatch(/if \(held\) return null;/);
  });

  /**
   * ⚠️ THE PRESS USED TO LAND IN SILENCE. Between the click and the row arriving
   * there is a round trip plus the dock's flight, and the chat showed nothing at
   * all — which is exactly the moment somebody presses the button again.
   */
  it("says Blot is about to speak, from the click", () => {
    const ctx = read("contexts/TutorialContext.jsx");
    // Up before anything is awaited. Nothing between it and the try block may
    // await — the scroll dispatch that lives there is synchronous by design.
    expect(ctx).toMatch(/setSaying\(\(n\) => n \+ 1\);(?:(?!await)[\s\S])*?\n\s*try \{/);
    // ⚠️ `finally`, or a failed write leaves a spinner up forever.
    expect(ctx).toMatch(/\} finally \{[\s\S]{0,220}?setSaying\(\(n\) => Math\.max\(0, n - 1\)\)/);
    // ⚠️ A COUNT, NOT A FLAG: two of these can overlap.
    expect(ctx).toMatch(/const \[saying, setSaying\] = useState\(0\)/);
  });

  /**
   * ⚠️ IT SITS BELOW THE MESSAGES, NEVER IN THE TRANSCRIPT. The transcript draws
   * above every message — an indicator up there would point at the top of the
   * thread for a row landing at the bottom.
   */
  it("shows that at the bottom, where the row will land", () => {
    expect(read("components/features/home/ActiveView.jsx")).toMatch(/\{coda\}/);
    expect(read("components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx"))
      .toMatch(/coda=\{isTutorialThread \? <TutorialSayingRow \/> : null\}/);
    // The same row every real turn uses, not a second kind of loading state.
    expect(read("components/features/tutorial/TutorialSayingRow.jsx"))
      .toMatch(/<ThinkingIndicator/);
  });

  /**
   * ⚠️ ONLY AN ANSWER THIS SESSION WROTE TYPES, and the id is the only honest
   * test. A row arriving through the history on a reload has to paste like every
   * other message; one written under the button just pressed has to write itself
   * out. Comparing timestamps would be guessing against the server's clock.
   */
  it("types what it just wrote and pastes what it loaded", () => {
    const src = read("components/features/tutorial/TutorialChoiceMessage.jsx");
    expect(src).toMatch(/freshChoiceIds\?\.has\(messageId\)/);
    expect(src).toMatch(/animate=\{fresh\}/);
    // The write path is what records the id, so a reload starts with none.
    expect(read("contexts/TutorialContext.jsx"))
      .toMatch(/setFreshChoiceIds\(\(prev\) => new Set\(\[\.\.\.prev, body\.messageId\]\)\)/);
  });

  /**
   * ⚠️ THE PANEL OWNS THE MESSAGE LIST, NOT THE CONTEXT THAT WRITES THE ROW. SWR
   * is keyed on the conversation several trees away, so without this the answer
   * sat in the database until something else happened to revalidate.
   */
  it("puts the new row on screen without a reload", () => {
    expect(read("contexts/TutorialContext.jsx"))
      .toMatch(/new CustomEvent\("blot:tutorial-choice"\)/);
    expect(read("components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx"))
      .toMatch(/addEventListener\("blot:tutorial-choice", onChoice\)/);
  });

  /**
   * ⚠️ THE DOCK IS ON SCREEN WHEN THE BOTTOM OF THE THREAD IS NOT. Pressing a
   * row while scrolled up wrote the thinking indicator and then the answer below
   * the fold, so the only visible result of the click was the row ticking.
   * Owner's report 2026-09-10.
   */
  it("scrolls the answer into view instead of writing it below the fold", () => {
    // The click arms follow mode, before the round trip the answer waits on.
    expect(read("contexts/TutorialContext.jsx")).toMatch(/followChat\(\)/);
    expect(read("lib/tutorial/followChat.js"))
      .toMatch(/new CustomEvent\("blot:tutorial-speaking"\)/);
    const panel = read("components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx");
    expect(panel).toMatch(/addEventListener\("blot:tutorial-speaking", onSpeaking\)/);
    expect(panel).toMatch(/followNow\?\.\(\)/);
    // followNow has to actually leave the orchestration hook to be callable here.
    expect(read("components/features/platform/PersistentChatPanel/useChatOrchestration.js"))
      .toMatch(/^\s*followNow,$/m);
  });

  /**
   * ⚠️ THE BUG THE OWNER SAW TWICE: the answer appears, then slides under the task
   * dock and stays there. `scrollIntoView({ block: "end" })` aims at the scroll
   * container's bottom edge — which is the one strip of it the sticky composer
   * covers — and `behavior: "smooth"` fires enough intermediate scroll events for
   * the panel to decide the reader has wandered off and stop following at all.
   * Owner's report 2026-09-10. See followChat.
   */
  it("never scrolls the walkthrough's own typing with scrollIntoView", () => {
    for (const f of [
      "components/features/tutorial/TutorialChoiceSection.jsx",
      "components/features/tutorial/TutorialOutro.jsx",
      "components/features/tutorial/TutorialTranscript.jsx",
    ]) {
      expect(read(f)).not.toMatch(/\.scrollIntoView\(/);
      expect(read(f)).toMatch(/followChat/);
    }
  });
});

/**
 * ⚠️ THE BUG: connect Meta, have live campaigns, be told none were detected.
 * There is ONE user_integrations ROW PER AD ACCOUNT, and getMetaIntegration
 * returns the first row of an unordered query — so the count ran against
 * whichever account Postgres happened to hand back first.
 */
describe("counting campaigns on a connected account", () => {
  const route = () => read("app/api/tutorial/meta-summary/route.js");

  it("reads every connected ad account, not just the first row", () => {
    expect(route()).toMatch(/\.eq\("platform", "meta"\)/);
    expect(route()).toMatch(/Promise\.allSettled/);
  });

  /** One slow account must not erase the campaigns on the others. */
  it("keeps the accounts that answered when one fails", () => {
    expect(route()).toMatch(/result\.status !== "fulfilled"/);
  });

  /**
   * ⚠️ A COUNT WE COULD NOT GET IS NULL, NEVER ZERO. "No campaigns yet" is a
   * claim about somebody's account, and making it because Meta timed out is Blot
   * confidently telling them their work does not exist.
   */
  it("never turns a failure into zero", () => {
    expect(route()).toContain("let campaignCount = null;");
    expect(route()).toMatch(/campaignCount = \(campaignCount \|\| 0\) \+/);
  });

  /** Duplicate rows for one ad account must not double the count. */
  it("counts each ad account once", () => {
    expect(route()).toMatch(/accounts\.some\(\(a\) => a\.ad_account_id === row\.ad_account_id\)/);
  });
});
