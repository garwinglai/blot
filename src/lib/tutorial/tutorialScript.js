/**
 * What Blot says during the welcome tutorial.
 *
 * ⚠️ COPY ONLY, NO JSX AND NO LOGIC. Which steps are on screen is
 * tutorialSteps.js's answer; this file is what each of them reads. Splitting
 * them is what lets the ordering be unit tested without rendering, and what
 * stops a copy edit from being able to break the unlock rules.
 *
 * ⚠️ WRITTEN AT SOMEONE WHO ALREADY RUNS ADS. The avatar is an owner-operator
 * spending $150 to $1,500 a day who taught themselves this. Explaining what CPA
 * stands for reads as condescension and is the fastest way to look like a toy.
 *
 * ⚠️ WHICH IS NOT LICENCE TO LEAN ON THE JARGON EITHER, AND THOSE ARE TWO
 * DIFFERENT RULES. "It picks the funnel I build" names a thing without saying
 * what changes, so it reads as filler to the beginner AND tells the expert
 * nothing. Say what actually differs: a t-shirt sells through a checkout and a
 * service through a signup. Concrete beats both defining the term and hiding
 * behind it.
 *
 * ⚠️ THIS IS A TOUR GUIDE, NOT A REFERENCE MANUAL, AND THE VOICE IS THE POINT.
 * It opens by introducing itself and it walks the owner from one step to the
 * next: what we are looking at, what I want you to do, and why it matters to the
 * ads. Every step has to hand off to the next one, so the walkthrough reads as
 * one continuous thing rather than eleven unrelated instructions.
 *
 * ⚠️ EXPLICIT ABOUT ITS OWN PRODUCT, TERSE ABOUT ADVERTISING. Those pull in
 * opposite directions and both are load-bearing. The owner has run Meta ads for
 * years and needs no help with CPA or the learning phase, but they have never
 * seen THIS, so "Creatives" and "the analysis" name screens they cannot picture
 * yet. Say what a panel is for and what a step buys them. Never explain the ads.
 *
 * ⚠️ NAME THE ADS, NOT THE ABSTRACTION. Blot is an ad agency, so the through-line
 * of every step is the campaign we are working toward: this is what your ads will
 * sell, this is where your ads will send people, this is what decides whether the
 * ads pay. A step that only describes a feature has lost the plot.
 *
 * ⚠️ SHORT SENTENCES, NO PADDING. Explicit is not the same as long. "Let me show
 * you the room" and "both of those are running now" were cut once for saying
 * nothing, and adding warmth back is not licence to bring them with it.
 *
 * ⚠️ NO EM DASHES AND NO SEMICOLONS — the house rule for anything a customer
 * reads. See CLAUDE.md, Design Philosophy.
 */

import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

/**
 * `nextUp` names the part of the product the NEXT block is about, and the
 * transcript prints it as a heading under the divider that follows this step.
 *
 * ⚠️ IT GOES ON THE STEP WHOSE DEBRIEF CLOSES A SECTION, NOT ON THE STEP IT
 * NAMES, because that is the only place the seam is real. Two blocks open by
 * finishing the previous step's business rather than starting their own — the
 * Brand block opens by explaining the menu the owner just hovered, and the
 * Campaigns block opens by reading back the pixel and campaigns of the Meta
 * account they just connected — so a heading above either would announce a
 * section and then not start it. Those two steps carry no debrief, which is
 * exactly why the rule "after a debrief" lands the headings in the right places
 * on its own. A structural test pins that.
 *
 * ⚠️ THE LABELS ARE THE MENU'S OWN ROW NAMES, verbatim from the `brand` bullets
 * above the rail. The heading is a promise about where the owner is going next,
 * and they are about to look for that word in the menu on the left.
 *
 * ⚠️ THE LABELS ARE VALIDATED AGAINST THE RAIL'S OWN ROW NAMES, not against a
 * list inside this file. They used to be checked against a bulleted description
 * of the menu in the `brand` step, which worked until that list was removed as
 * redundant and left the headings checked against nothing. See railRows.js.
 */

/**
 * The `card` on each step is the thing the owner acts on. Its `kind` is what
 * TutorialStepBlock switches on:
 *
 *   action  — one button that starts background work (the two scans)
 *   task    — a row that completes itself when the owner does the thing
 *   tasks   — several such rows, one per `parts` entry on the step
 *   confirm — a Done button, for work Blot cannot detect from the outside
 *   connect — the Meta row, which opens Integrations and watches for a real
 *             spendable ad account rather than for a click
 */
/**
 * ⚠️ THE ONE EXCEPTION TO "COPY ONLY, NO LOGIC" ABOVE, and it is narrow: the
 * bullets that DESCRIBE the rail and the two lines that hand off to the step
 * after Products both name rows that the landing-page switch can remove. Those
 * are not decisions about what runs, they are the copy staying true to the
 * screen. See landingPageEnabled.js.
 */
export const TUTORIAL_SCRIPT = {
  /**
   * ⚠️ THE LAST BLOCK IS A QUESTION, AND ANSWERING IT ENDS THE WALKTHROUGH. It
   * replaced three steps that toured panels. Picking any of the three finishes
   * the tutorial, which opens the chat and fires the confetti, and the card
   * itself travels up to sit above the composer as a to-do list. The other two
   * stay there to be tried whenever.
   */
  choose: {
    lines: ["Now, let's dive into what you came here for.", "What do you want to try first?"],
    card: { kind: "choose" },
  },

  /**
   * ⚠️ THE GREETING USES A NAME AND HAS TO SURVIVE NOT HAVING ONE. It reads "Hi
   * Austin" off `signals.firstName`, falls back to the business name, and falls
   * back again to a plain hello. Email signups never supply a first name, so the
   * nameless version is not an edge case, it is a large minority. See
   * TutorialStepBlock for the assembly.
   */
  site_scan: {
    lines: [
      // The name is prepended by TutorialStepBlock. This is the rest of it.
      "I'm Blot.",
      "Here to run and manage your Meta ads.",
      "My goal is to help you to achieve your goals.",
      "In this tutorial you'll get to test the three things I do well:",
    ],
    /**
     * ⚠️ A NUMBERED LIST, NOT BULLETS, because these are the three halves of the
     * job rather than three properties of one thing. TutorialRankedList already
     * numbers, and the owner asked for it numbered.
     */
    ranked: [
      { title: "Plan and create campaigns" },
      { title: "Monitor, analyze and scale campaigns" },
      { title: "Create ads, hooks and copy" },
    ],
    after: [
      "And yes, I can push and manage campaigns direclty on Meta, when you want.",
      "For safety, I never execute anything until you approve. You always have oversight.",
      "We'll start by pulling some products from your website.",
    ],
    card: {
      kind: "action",
      title: "Pull my products",
      // ⚠️ ONE SHORT LINE. It shares a subline with the owner's domain on a
      // single-row card, so anything longer wraps the card back to the height it
      // was just cut down from.
      body: "A few products to start. Add the rest yourself.",
      cta: "Yes, pull them in",
      running: "Reading your site",
      doneLabel: "Products on the way",
      skipLabel: "Skip this",
    },
  },

  page_scan: {
    lines: [
      "Now your landing page. That is where my ads will send your buyers.",
      "A weak page wastes good ad spend. Let me read it properly.",
    ],
    card: {
      kind: "action",
      title: "Read my landing page",
      // Same one-line rule as the card above. The prose two lines up already says
      // why this matters, so the card only has to say what it does.
      body: "How it holds someone arriving cold from an ad.",
      cta: "Yes, read it",
      running: "Reading your landing page",
      doneLabel: "Analysis on the way",
      skipLabel: "Skip this",
    },
  },

  /**
   * ⚠️ IT FILLS THE WAIT, WHICH IS WHY IT IS SECOND. The product scrape starts on
   * the first step and runs about a minute, so this step is what the owner does
   * while it works. The opening line says so out loud rather than leaving them to
   * wonder what happened to the thing they just asked for.
   */
  brand: {
    lines: [
      "While I grab your products, let's review your brand.",
      "Your brand shapes campaign strategy and ad angles.",
      "Open your Brand from the left menu, or the tab below.",
    ],
    card: {
      kind: "task",
      task: "brand",
      label: "Open Brand",
      feature: "brandkit",
    },
    debrief: [
      "That's your brand, pulled from your website.",
      "Review and fix anything now, or come back after this tutorial.",
    ],
    nextUp: "Products",
  },

  /**
   * ⚠️ IT WAITS FOR THE SCRAPE, AND THE WAITING LINE STAYS ON SCREEN AFTERWARDS.
   * TutorialStepBlock keeps it once it has been shown rather than swapping it for
   * the finished copy: the transcript is a record of what happened, and a line
   * that deletes itself the moment it stops being true is the same bug /start's
   * "analysis finished" event was written to avoid. An owner whose products were
   * already in never sees it at all, which is correct.
   *
   * ⚠️ THESE FIELDS MATCH THE MATH, NOT THE INTUITION, AND ON AOV THE TWO
   * DISAGREE. Break-even is UNIT PRICE x margin, not AOV x margin: a cold Meta
   * buyer does not realise the store basket, and pricing off it hid a genuinely
   * losing CPA behind an amber verdict on a real account. DO NOT "improve" this
   * by promoting AOV. See project_aov_vs_unit_price.
   */
  products: {
    waiting: ["Still pulling your products. This should take about a minute."],
    lines: [
      "Done pulling your products. I pulled a few to start.",
      "I use your product economics to plan budgets, spend and return on ad spend.",
      "Help me fill in the empty slots I couldn't find.",
    ],
    bullets: [
      "Price: what you charge for it.",
      "Average order value (AOV): optional. What does a buyer usually spend in one order?",
      "Margin: what percent of your product price do you keep?",
      "Type: physical, digital, service or subscription.",
    ],
    /**
     * ⚠️ TWO ROWS, AND THE ORDER IS THE POINT. It was one signal-driven row
     * saying "Add price, margin and type to every product", which asked the owner
     * to go and fill in fields on a panel they had never opened. Worse, on an
     * account whose products already carried those fields the row arrived
     * pre-ticked and the whole step completed without anybody looking at
     * anything. Look first, then fill in.
     *
     * ⚠️ THE FIRST ROW TICKS ON THE PANEL OPENING AND THE SECOND ON THE FIELDS.
     * `stepKeyForPanel("products")` maps the panel to the first row's task, and
     * the second is `completedBy: "signal"` so it can only be answered by a
     * product actually carrying a margin and a type. Both are the same panel,
     * which is fine: the rows are two different jobs in it.
     */
    card: {
      kind: "tasks",
      tasks: [
        { task: "products", label: "View your products", feature: "products" },
        {
          task: "product_details",
          label: "Add price, margin and type to every product",
          feature: "products",
          completedBy: "signal",
        },
      ],
    },
    after: ["Set these on each product and I'll use them in every campaign."],
    debrief: ["Great, your profile is set."],
  },

  /**
   * ⚠️ "EVERY CAMPAIGN GETS ITS OWN READ" IS LITERALLY TRUE, NOT A PROMISE.
   * resolvePageAudit takes the campaign's `product`, `objective`, `situation` and
   * `adCreative`, and its reuse lookup is keyed on the product — so a campaign
   * read is judged against that campaign, and a general read cannot stand in for
   * one about a specific product. Checked against the code before it was written
   * here, because a tutorial that oversells the product is the worst place to
   * find out. See services/analysis/onDemand/pageAuditStore.
   */
  landing: {
    lines: [
      "Your landing page read is ready.",
      "I rated it on speed, clarity, and what makes people leave. Open Landing page to see it.",
    ],
    card: {
      kind: "task",
      task: "landing",
      label: "Open my landing page read",
      feature: "landing",
    },
    debrief: [
      "Your read is on the left. This one was general, just to show you.",
      "When you build a campaign I read the page again, for that product. Next, let's connect Meta.",
    ],
    // ⚠️ NO `nextUp: "Integrations"` ANY MORE. The heading is a promise about a
    // row in the menu, and Integrations moved into the account menu at the foot
    // of the rail, so naming it sent the owner scanning a rail it is not in. The
    // hand-off is the last debrief line instead. Same call as product_details.
  },

  /**
   * ⚠️ THE DEBRIEF BRANCHES ON WHETHER THEY CONNECTED OR SKIPPED, and the skip
   * version has to be honest about what it costs rather than waving it away.
   * Building ads and campaigns still works without Meta; managing live campaigns
   * does not. TutorialStepBlock picks between these two.
   */
  meta: {
    lines: [
      "One more step before we test creating ads and campaigns.",
      "Connect your Meta account. It takes about 10 seconds.",
    ],
    card: {
      kind: "connect",
      task: "meta",
      label: "Connect Meta",
      doneLabel: "Meta connected",
      feature: "integrations",
      // ⚠️ ONLY SHOWN AFTER A CONNECT ACTUALLY FAILS. See TutorialConnectCard.
      skipLabel: "Skip for now",
    },
    debrief: ["Great, we're connected."],
    skippedDebrief: [
      "Since you skipped Meta, you can still build campaigns and ads.",
      "I won't be able to manage your Meta campaigns until you connect.",
      "You can connect later in your profile integration settings.",
    ],
    /**
     * ⚠️ THE ONE HEADING THAT IS NOT A PLACE, AND IT USED TO SAY "Campaigns".
     * That was true when connecting Meta handed straight into a tour of the
     * Campaigns panel; the step after it now asks what the owner wants to try, so
     * the heading was announcing a destination the walkthrough never goes to and
     * sending them scanning the rail for it. Every other heading names a menu row
     * verbatim because the owner is about to go looking for that exact word —
     * this one names the section of the conversation instead, which is what
     * follows it. Owner's call 2026-09-10.
     */
    nextUp: "Try it out",
  },
};

/**
 * What Blot says once the gate is off. Rendered under the last step rather than
 * as a step of its own, because there is nothing left to do to it.
 */
export const TUTORIAL_OUTRO = {
  // ⚠️ FIRST PERSON, same fix as the unlock cta. "Your agent Blot is unlocked"
  // is me announcing myself by name in the third person.
  lines: [
    "Congratulations. The tour is done and I'm unlocked.",
    "Try one of these first to get a feel for how I work. Ask me anything as you go.",
  ],
};

/**
 * ⚠️ ONE TITLE FOR BOTH PLACES THE TASKS APPEAR, because they are the same box.
 * The preview inside the last step animates into the dock above the composer on
 * unlock (a shared `layoutId` — see TutorialTasksDock), and a card that changes
 * its own heading mid-flight reads as two different boxes swapping rather than
 * one moving.
 */
export const TUTORIAL_TASKS_TITLE = "Try these first";

/**
 * The three activation tasks that sit above the composer once the tutorial is
 * done, in the order Blot recommends.
 *
 * `prompt` fills the composer rather than sending, so nothing is ever spent
 * without the owner pressing send. `signal` is what marks it complete, checked
 * against real work rather than against the click.
 */
export const TUTORIAL_TASKS = [
  {
    id: "copy_ad",
    signal: "ad_copied",
    // The button in the picker. Short, because three sit in a row.
    choice: "Create an ad",
    title: "Create an ad",
    body: "The fastest way to an ad you like.",
    /**
     * ⚠️ THE GUIDANCE IS WHAT BLOT SAYS AFTER THIS ONE IS PICKED, and it is here
     * rather than in the component because it is product copy. `opening` is the
     * prose, `ranked` is the numbered list, and `tryThis` is the boxed
     * instruction. The closing "play around" line is assembled by
     * TutorialChoiceMessage, because it names whichever choices are still left.
     */
    guidance: {
      opening: [
        "Great choice. Let's create an ad together. There are a few ways to generate an ad.",
      ],
      ranked: [
        { title: "Copy a template or a competitor ad." },
        { title: "Generate one with your product image." },
      ],
      tryThis: [
        "Ask me in the chat to generate an ad and see what happens.",
        "Type @ to tell me which product.",
      ],
    },
    /**
     * ⚠️ THE PROMPT IS NOW THE COPY BUTTON IN THE "TRY THIS" BOX, and it used to
     * be dead. Both prompts were written for a drawer inside the dock row that no
     * longer expands, so nothing read them for a while. The box used to end on
     * "I use your product image to generate ads", which is a fact about me rather
     * than something to do — owner's call 2026-09-10 to make that last line the
     * thing you can take to the composer instead.
     *
     * ⚠️ IT CARRIES THE "@" SO PASTING IT IS ENOUGH. Typing the tag by hand is
     * the one mechanic most likely to be skipped, and a prompt that arrives in the
     * composer without it asks about a noun rather than about their catalogue.
     */
    prompt: "Generate an ad for @",
    /**
     * ⚠️ THE WAIT IS SET BEFORE IT STARTS, NOT EXPLAINED AFTERWARDS. An image is
     * the one thing in this product that takes minutes rather than seconds, and
     * this is the first one the owner ever asks for — so a blank-looking chat at
     * ninety seconds is somebody deciding the thing is broken and reloading.
     * Naming the number next to the button that starts it costs a line.
     */
    promptNote: "On high thinking, takes 1 to 5 minutes.",
    steps: [
      "Open Creatives from the menu on the left",
      "Pick a template or a competitor ad you like",
      "Send it to chat, tag your product with @, and tell me the angle",
    ],
  },
  {
    id: "draft_campaign",
    signal: "first_campaign_created",
    choice: "Create a campaign",
    title: "Draft a campaign",
    body: "A full plan to read before you spend.",
    guidance: {
      opening: [
        "Splendid choice. Let's draft a campaign for you.",
        "There are a few ways to ask for a campaign plan.",
      ],
      /**
       * ⚠️ THE TIMES ARE REAL AND HAVE TO STAY REAL. This reader checks, and a
       * quoted wait that is wrong is worse than no wait at all.
       */
      ranked: [
        { title: "I generate everything.", formula: "5 to 10 min" },
        { title: "I chat with you to strategize.", formula: "10 to 15 min" },
        { title: "You do it and ask me for advice.", formula: "20 to 30+ min" },
      ],
      after: ["For this tutorial, I recommend trying number two."],
      tryThis: [
        "Ask me in the chat to create a campaign and see what happens.",
        "Type @ to tell me which product.",
      ],
    },
    /**
     * ⚠️ THE "@" IS LAST SO THE PRODUCT PICKER OPENS ON ARRIVAL. parseInput only
     * fires the picker when nothing follows the trigger, so the owner lands in the
     * composer with their catalog already open and one thing to choose. That holds
     * for a paste as well as for a typed character, which is what makes this
     * copyable rather than merely readable.
     */
    prompt: "Create a campaign for me with a $100/day budget for @",
  },
  {
    id: "analyze_campaign",
    signal: "campaign_analyzed",
    choice: "Analyze a campaign",
    title: "Analyze a campaign",
    body: "I say what is working and what to change.",
    /**
     * ⚠️ THIS ONE HAS THREE ANSWERS AND ONLY ONE OF THEM IS THE FEATURE. Without
     * Meta there is nothing to read; with Meta but no campaigns there is nothing
     * to read either. Offering "let's analyze a campaign" to either would be the
     * walkthrough failing to look at the account it just connected.
     */
    guidance: {
      noMeta: [
        "Since you skipped Meta, we don't have anything to analyze.",
        "Connect Meta in your profile integration settings, then ask me again.",
      ],
      noCampaigns: [
        "No campaigns were detected.",
        "To analyze campaigns there has to be a past or active campaign on Meta.",
        "Run a live campaign first and we can analyze that.",
      ],
      opening: [
        "Fantastic choice. Let's analyze a campaign.",
        "I detected a few campaigns on your account.",
      ],
      tryThis: ["Ask me in the chat to analyze a campaign and see what happens."],
      after: [
        "For active campaigns you can put me on a schedule. Daily, every two days, or weekly.",
        "I'll give you the analysis and what I'd do next to grow it.",
      ],
    },
    /**
     * ⚠️ NO "@" ON THIS ONE, AND THAT IS NOT AN OVERSIGHT. The tag names a product
     * and this asks about a campaign, so pasting one in would open the catalogue
     * picker over a question that has nothing to do with the catalogue. The box
     * still gets its copy button, because the reason for the button is the
     * composer, not the tag.
     */
    prompt: "Analyze my most recent campaign for me.",
    /**
     * ⚠️ `requires` HIDES THE DOCK ROW ENTIRELY rather than caveating it, but the
     * CHOICE is always offered: an owner who skipped Meta still needs to be told
     * why analysis is not available, and hiding the option would leave them
     * wondering what the third thing was.
     */
    requires: "hasCampaigns",
  },
];

/**
 * The line that closes every branch, naming whatever is still untried.
 *
 * ⚠️ IT IS ASSEMBLED, NOT WRITTEN OUT, because "try creating or analyzing a
 * campaign" is wrong the moment one of those is already done. A closing line that
 * points at finished work is the walkthrough not reading its own checklist.
 */
export const CHOICE_CLOSING = {
  lead: "Play around. When you're finished,",
  remaining: (labels) =>
    labels.length === 0
      ? "that's everything I wanted to show you."
      : `try ${labels.join(" or ")} from the tasks above.`,
};

export const TRY_THIS_TITLE = "Try this";

/**
 * The button that appears in the dock's title row once all three are ticked.
 *
 * ⚠️ THE ENDING IS NOW ASKED FOR, NOT DELIVERED. Finishing the third task used to
 * drop the congratulations into the transcript on its own, which lands while the
 * owner is still reading whatever they just built — and the dock vanished with
 * it, taking the record of what they had done. The dock stays, the last row ticks,
 * and this appears in its heading as the one thing left to press. Owner's call
 * 2026-09-10.
 *
 * ⚠️ ONE WORD, AND IT IS A VERB. "Completed tasks" named the list it was sitting
 * in — which is what the heading beside it already does — so it read as a status
 * on the rows rather than as the button that ends the tour. Owner's call.
 */
export const TASKS_DONE_LABEL = "Complete";

/**
 * What Blot says once all three have been tried.
 *
 * ⚠️ THE NEW CHAT TIP IS THE LAST THING, AND IT IS ACTIONABLE. Every other line
 * here is a summary; this one asks for one more click and the rail row glows to
 * meet it. A tour that ends on a paragraph ends on nothing.
 */
export const TUTORIAL_FINALE = {
  /**
   * ⚠️ NO EMPTY STRING AT THE END. A blank line renders as an empty paragraph and
   * as a pause in the typewriter, both of which read as the ending having broken
   * off mid-thought. Spacing is the component's job.
   */
  lines: [
    "Congrats. You've completed the tutorial!",
    "Here's a trick.",
    "Want to know what or how to do something in Blot? Just ask!",
    "You can do everything in chat.",
    "You can also do it in the left panels.",
  ],
  tipTitle: "Last few tips",
  /**
   * ⚠️ A LIST, BECAUSE THERE IS MORE THAN ONE NOW. It was a single `tip` string
   * and the heading already said "tips", so the box promised several and showed
   * one. Each is a thing they can go and do tomorrow, not a description of a
   * feature.
   */
  tips: [
    "Find and upload templates and competitor ads in the Creatives menu.",
    "Start a new chat per topic so it stays focused.",
  ],
  /**
   * ⚠️ THE LAST BEAT IS A BUTTON, NOT A SENTENCE. "Try starting a new chat from
   * the left menu" is an instruction to go and find something, at the end of a
   * walkthrough whose whole job was showing people where things are — so it asked
   * for one more hunt when it could just do it. A tour that ends on a paragraph
   * ends on nothing; this ends on one press.
   */
  cta: { label: "Start a new chat", body: "One topic per chat keeps me focused." },
  overlay: "Tutorial completed",
};
