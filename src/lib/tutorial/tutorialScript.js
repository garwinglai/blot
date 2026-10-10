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

/**
 * The intro: the first thing a new account sees, in the tutorial's own thread.
 * TutorialIntro prepends "Hi {name}, I'm Blot." to `lines`.
 *
 * ⚠️ CONNECT META COMES FIRST AND LOUDEST (owner's call 2026-10-09). Picking a
 * task starts the tutorial, so there is no Start button: they are already in
 * it. Skip is the only other door.
 */
export const TUTORIAL_INTRO = {
  lines: [
    "I help run and manage your Meta ads.",
    "I can generate ads, run entire campaigns, or analyze your existing campaigns.",
    "Try it out below!",
  ],
  // Its own line so it can drop off once Meta is connected.
  metaLine: "The first thing I recommend is connecting your Meta account. It takes 10 seconds.",
  connect: "Connect Meta",
  connected: "Meta connected",
  // The button's label through each phase of the connect (see connectPhase).
  connecting: { window: "Finish in the Meta window", exchange: "Connecting Meta", done: "Finishing up" },
  pick: "Try one.",
  skip: "Skip tutorial",
  started: "Tutorial started. Your three tasks are above the chat box.",
  skipped: "Tutorial skipped. Tips are in the top right whenever you want them.",
  newChat: "Start new chat",
};

/** A task's own chat, while the server is still making it. See TutorialTaskChatPrelude. */
export const TUTORIAL_TASK_CHAT = {
  preparing: "Getting this chat ready...",
};

/**
 * The three tasks, as the intro and the strip above the chat box name them.
 * Keyed by the task ids in tutorialSteps (TASK_IDS).
 */
export const TUTORIAL_TASK_COPY = {
  ad: { title: "Make an ad", body: "For one of your products, ready in a few minutes." },
  analysis: { title: "Analyze a campaign", body: "I read a Meta campaign and say what to change." },
  campaign: { title: "Build a campaign", body: "A full draft, ready to launch when you are." },
};

/** The strip above the chat box while the tutorial runs. */
export const TUTORIAL_STRIP = {
  title: "Welcome tutorial",
  count: (done, total) => `${done} of ${total} done`,
  skip: "Skip tutorial",
  inProgress: "In progress",
  skipped: "Skipped",
};

/**
 * The floating tips list for someone who skipped. Keyed by the ids in
 * tutorialSteps (CHECKLIST).
 */
export const CHECKLIST_COPY = {
  title: "Get to know Blot",
  hide: "Hide for good",
  resume: "Resume tutorial",
  items: {
    brandkit: {
      title: "Review your Brand Kit",
      body: "What I learned from your site. It shapes every ad.",
    },
    products: { title: "Add your products", body: "I build ads and budgets around them." },
    campaign: { title: "Build a campaign", body: "Ask me in chat, or start one in Campaigns." },
    analysis: { title: "Analyze a campaign", body: "Pick one and I say what to change." },
    auto_agent: {
      title: "Schedule an auto-agent",
      body: "I check your campaigns on a schedule and email you only when something needs you.",
    },
    creatives: { title: "Make an ad in chat", body: "Ask me for an ad for one of your products." },
  },
};

/**
 * The ad task, as Blot walks it in the thread (TutorialAdTask). It reads live
 * state, so each line is for one state: no product yet, pulling, pull failed,
 * products ready, ad on its way, ad made.
 */
export const AD_TASK = {
  intro: "Let's make an ad.",
  needProduct:
    "First we'll need to add some products. I can pull a few from your site to test, or add one manually.",
  // Services, software and apps have no shelf to pull from. See businessType.
  needOffer:
    "First I need what you sell. Add it by hand as a product: a name, a price and a picture.",
  pull: "Pull products",
  addByHand: "Add products",
  pulling: "I'm pulling a few products from your website...",
  failed: {
    empty: "I couldn't read products off your site. Add one by hand and we'll keep going.",
    no_site: "I don't have a website on file for you. Add a product by hand.",
    billing: "This needs credits you don't have right now. Pick a plan and I'll run it.",
    other: "I couldn't pull products from your site. Add one by hand and we'll keep going.",
  },
  pick: "Pick a product and I'll make the ad.",
  making: (title) =>
    `Making an ad for ${title}. Pick a direction below and it takes a few minutes.`,
  done: "Your ad is below.",
};

/** The analysis task, walked live in the thread (TutorialAnalysisTask). */
export const ANALYSIS_TASK = {
  intro:
    "Let's analyze a campaign.",
  needMeta: "First, connect Meta so I can see your campaigns. It takes about 10 seconds.",
  noCampaigns:
    "I don't see any campaigns on this Meta account yet. Build one in the campaign task first.",
  pick: "Which campaign should I analyze?",
  paused: "Paused",
  ended: "Ended",
  running: (name) =>
    `Analyzing ${name}. This takes about 3 to 4 minutes, and you can keep chatting meanwhile.`,
  failed: "That read didn't finish. Try again in a moment.",
  retry: "Try again",
  skip: "Skip this task",
  skipped: "Skipped. You can analyze a campaign any time from Campaigns.",
  done: "Your analysis is ready.",
};

/** The campaign task, walked live in the thread (TutorialCampaignTask). */
export const CAMPAIGN_TASK = {
  intro:
    "Let's build a campaign.",
  pick: "Which product is this campaign for?",
  building: (title) =>
    `Building a campaign for ${title}. Answer few questions below and I'll take it from there.`,
  done: "Your campaign draft is ready.",
};

/**
 * What Blot says once a campaign draft is built (CampaignBeat): the draft, the
 * morning check, the Brand Kit, then Meta. Each topic is said in full the first
 * time it comes up in the tutorial, and in one line after that.
 */
export const CAMPAIGN_BEAT = {
  lines: [
    "Your campaign draft is ready. Nothing is live, and nothing goes to Meta until you approve it.",
  ],
  open: "Open the draft",
  agent: {
    full: "When you launch it, I check it every morning at 8 and email you only when something needs you. That's already set up for this campaign.",
    soft: "When you launch it, the morning check starts on its own.",
  },
  brandKit: {
    full: "Your Brand Kit decided the angles and the copy in this draft. The closer it is to how you'd describe your business, the better every campaign gets.",
    soft: "Your Brand Kit shaped this draft too.",
  },
  meta: {
    full: "Last step before you can launch: connect Meta. It takes about 10 seconds.",
    connected: "You're connected to Meta, so you can launch it whenever you're ready.",
  },
};

/** The morning check offer, after an analysis (AutoAgentOffer). */
export const AUTO_AGENT = {
  turnOn: "Turn on the morning check",
  on: "Morning check is on. I'll read it every day at 8am.",
  waiting: "Morning check is set. It starts the day this campaign runs again.",
  already: "This campaign already has a morning check.",
  failed: "Couldn't turn it on. You can do it in Settings under Auto Agent.",
  openReport: "Open the report",
};

/**
 * What Blot says once a task's result lands, as its own message at the bottom of
 * the thread so it reads after the thing it is about. `content` is the row's
 * stored text (what the model reads as history); the rendered block is built
 * from the rest. A `_soft` variant is used when the topic was already introduced.
 */
const BRAND_KIT_FULL = [
  "One thing worth a minute: your Brand Kit.",
  "I filled it in from your site. It decides the angles, the copy and the look of every ad and campaign I make. The closer it is to how you'd describe your business, the better the results.",
];
const BRAND_KIT_SOFT = [
  "Your Brand Kit shaped this one too. Fix anything there and every ad and campaign after it gets better.",
];

export const TUTORIAL_BEATS = [
  {
    id: "ad_done",
    lines: [
      "Your ad is ready. Creatives is open now in the menu on the left.",
      "Every ad you make is saved there, next to templates and competitor ads you can copy.",
    ],
    brandKit: BRAND_KIT_FULL,
  },
  {
    id: "ad_done_soft",
    lines: ["Your ad is ready. Creatives is open now in the menu on the left."],
    brandKit: BRAND_KIT_SOFT,
  },
];

export const BRAND_KIT_CTA = "Open Brand Kit";

const AGENT_FULL = [
  "I can do this for you every morning. At 8am I read the campaign again and email you only when something needs you.",
];
const AGENT_SOFT = [
  "Want me to keep checking this one every morning? I'll only email you when something needs you.",
];

TUTORIAL_BEATS.push(
  { id: "campaign_done", lines: CAMPAIGN_BEAT.lines, campaign: true },
  {
    id: "analysis_done",
    lines: ["Your analysis is ready. Open the report to see what I found."],
    autoAgent: AGENT_FULL,
  },
  {
    id: "analysis_done_soft",
    lines: ["Your analysis is ready. Open the report to see what I found."],
    autoAgent: AGENT_SOFT,
  }
);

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
    tutorialTask: "ad",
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
    tutorialTask: "campaign",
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
    tutorialTask: "analysis",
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
      : `try ${labels.join(" or ")} from the list above the chat box.`,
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
    "Start a new chat for each topic. Long chats make me slower and less sharp.",
    "Type @ to pick one of your products.",
    "Type # to pick a saved image or ad.",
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
