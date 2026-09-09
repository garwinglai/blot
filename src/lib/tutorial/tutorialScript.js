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
 * ⚠️ NOT ON `products`. Its debrief hands straight to product_details ("while
 * you're on this screen"), which is the same section and the same panel, so a
 * heading there would break one instruction in half.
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
export const TUTORIAL_SCRIPT = {
  site_scan: {
    lines: [
      "Hello, and welcome. I'm Blot, and I'm trained to run your Meta ads for you. I plan the strategy, pick who to target, set the budgets, make the ads, and read the numbers once they are live.",
      "You approve everything before it runs. I never spend your money without you saying yes first.",
      "Let me walk you through the place so you know where everything is, then we will build a campaign and an ad together. It takes about two minutes.",
      "First I need to know what you sell, because that is what your ads will be selling.",
    ],
    card: {
      kind: "action",
      title: "Pull my products",
      // ⚠️ ONE SHORT LINE. It shares a subline with the owner's domain on a
      // single-row card, so anything longer wraps the card back to the height it
      // was just cut down from. Names, prices and photos do not need saying: the
      // Products panel shows them a step later.
      body: "A few products to test with. Add the rest yourself.",
      cta: "Yes, pull them in",
      running: "Reading your site",
      doneLabel: "Products on the way",
      skipLabel: "Skip this",
    },
  },

  page_scan: {
    lines: [
      "Got it. Next I need to see your landing page, because that is where every ad will send your customers. If the page does not convince them, no amount of ad spend fixes it.",
      "When you signed up I only timed how fast it loads. Let me read the whole thing properly this time.",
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

  rail_hover: {
    lines: [
      // ⚠️ "THOSE READS", NOT "BOTH OF THOSE". Either scan can be skipped when it
      // fails, and a line that counts them is wrong the moment one is missing.
      "Those reads are running in the background now. You will see them finish just above the chatbox below. We can keep moving while my agents work.",
      "Now let me show you around. Everything I do lives in the menu on the left edge of your screen.",
      "Hover over it to open it up.",
    ],
    card: {
      kind: "task",
      task: "rail_hover",
      label: "Hover over the menu on the left",
    },
  },

  brand: {
    lines: ["That's your menu. Here's what each row does:"],
    /**
     * ⚠️ EACH ROW IS DESCRIBED BY WHAT YOU DO IN IT, NOT BY WHAT IT HOLDS. The
     * Landing page row used to read "the read I started a moment ago", which is
     * true for about a minute and meaningless in the chat library a month later.
     * Every one of these has to still make sense to somebody scrolling back.
     */
    bullets: [
      "Campaigns: build campaigns, launch to Meta, and track how it performs",
      "Creatives: your ads, plus my templates and competitor ads",
      "Landing page: analyze the page your ads send people to",
      "Products: store your products, I use this for campaign building",
      "Brand: your voice, your colours, and who you're selling to",
      "Integrations: your Meta ad account and others",
    ],
    after: [
      "We'll go through each of these briefly, starting with Brand. This is your brand context, avatar and voice. Make sure this is complete. I use this information in strategizing campaigns, generating ads, and anlayzing campaign performance.",
      "Open Brand and check what I have on you.",
    ],
    card: {
      kind: "task",
      task: "brand",
      label: "Open Brand",
      feature: "brandkit",
    },
    debrief: [
      "That's your brand kit. Your business details, your brand voice, the colours I use in ads, and the audience you're selling to.",
      "Have a read and fix anything that's off. Every campaign and ad I write from here on uses it.",
      "When you're ready, let's look at Creatives.",
    ],
    nextUp: "Creatives",
  },

  creatives: {
    lines: [
      "Creatives has three tabs: your own ads, my ad templates, and competitor ads.",
      "There are a few ways to generate an ad. The more context you provide, the better the result:",
    ],
    ranked: [
      {
        title: "Copy an ad that already works",
        formula: "reference ad + your product photo + your angle",
      },
      {
        title: "Your product photo plus a description",
        formula: "your product photo + what you want",
      },
      {
        title: "Words only",
        formula: "what you want",
      },
    ],
    after: [
      "Checking where we store your creatives, templates, and where you can find competitor ads on Meta below.",
    ],
    /**
     * ⚠️ ONE DEBRIEF PER ROW, EACH NAMING THE NEXT ROW. The owner clicks one tab
     * at a time and the panel is right there in front of them, so the answer has
     * to be about the tab they just opened. Each one hands off to the next, which
     * is what keeps three separate clicks reading as one instruction.
     */
    card: {
      kind: "tasks",
      tasks: [
        {
          task: "creatives_mine",
          label: "My creatives",
          feature: "assets",
          debrief: [
            "All your stored ads live here. You can upload your own ads or generate them in Blot.",

          ],
        },
        {
          task: "creatives_templates",
          label: "Ad templates",
          feature: "assets",
          debrief: [
            "These are ad layouts I've already built. Pick one and I'll rebuild it with your product, your colours and your words.",
            "This is the fastest way to a good ad.",
          ],
        },
        {
          task: "creatives_competitors",
          label: "Competitor ads",
          feature: "research",
          debrief: [
            "These are real ads other brands are running right now, pulled from Meta's public Ad Library. Search a brand or an industry to see what's out there.",
            "Send any of them to me and I'll rebuild it for your product. That's Creatives done, let's look at Products.",
          ],
        },
      ],
    },
    // ⚠️ THE LAST ROW'S DEBRIEF IS THIS STEP'S DEBRIEF. Clicking the third tab
    // finishes the step, so the seam is under that row's answer, not under a
    // step-level one this step is forbidden from having (see the "rows or the
    // step, never both" rule).
    nextUp: "Products",
  },

  products: {
    lines: [
      "My read of your site finished. Here's what I found.",
      "Open Products and check the prices. Add anything I missed, and remove anything you don't want to advertise.",
    ],
    card: {
      kind: "task",
      task: "products",
      label: "Open Products",
      feature: "products",
    },
    debrief: [
      "That's your product list. Anything in here I can build ads for, and you can add or remove them whenever.",
      "While you're on this screen, there are a more fields I need.",
    ],
  },

  /**
   * ⚠️ THESE EXPLANATIONS MATCH THE MATH, NOT THE INTUITION, AND ON AOV THE TWO
   * DISAGREE. Break-even is UNIT PRICE × margin, not AOV × margin: a cold Meta
   * buyer does not realise the store basket, and pricing off it hid a genuinely
   * losing CPA behind an amber verdict on a real account. So margin is described
   * as the number that decides break-even and AOV is described as context,
   * because that is what each one actually does. See project_aov_vs_unit_price.
   * ⚠️ DO NOT "IMPROVE" THIS BY PROMOTING AOV — that is the bug, rewritten.
   */
  product_details: {
    lines: ["Set these on each product and I'll use them in every campaign."],
    /**
     * ⚠️ EACH BULLET IS A DEFINITION AND A REASON, IN THAT ORDER, AND NOTHING
     * ELSE. Both halves earn their place: without the definition the owner does
     * not know what to type, and without the reason they treat it as a form to
     * get past rather than a number I will hold them to.
     */
    bullets: [
      "Price: Your product's price.",
      // ⚠️ NO BARE "FUNNEL". The word is a category label, not an explanation —
      // it names the thing without saying what changes. What actually changes is
      // the path a buyer takes, so the copy describes THAT: a checkout and a
      // signup are different campaigns because they are different journeys.
      "Type: physical, digital, service or subscription.",
      // ⚠️ "BREAK-EVEN" STAYS IN THIS LINE. It is the whole reason margin is asked
      // for, and a test pins it here to keep the AOV note below from creeping in
      // and becoming the bid basis. See project_aov_vs_unit_price.
      "Margin: what percentage of your product price do you keep as profit?",
      // ⚠️ THE CONTRAST IS THE POINT, NOT DECORATION. "Optional" alone reads as
      // us ignoring a number they can see in Shopify. Naming what I use instead
      // is what stops that.
      // ⚠️ A COLON LIKE THE THREE ABOVE, NOT A PIPE. TutorialBullets emphasises
      // whatever sits before the first colon, so the pipe left this one row the
      // odd one out with no label picked out.
      "Average order value (AOV): optional. When customers order your product, how much do they normally spend?",
    ],
    card: {
      kind: "task",
      task: "product_details",
      label: "Add price, margin and type to every product",
      feature: "products",
      /**
       * ⚠️ OPENS A PANEL BUT IS NOT FINISHED BY OPENING IT. Every other panel row
       * ticks the moment its panel appears; this one ticks when a product
       * actually carries the two fields (isStepDone reads `hasProductDetails`).
       * The marker exists so the structural test that pairs each row with
       * stepKeyForPanel knows to skip it rather than demanding a mapping that
       * would tick the step for merely looking.
       */
      completedBy: "signal",
    },
    debrief: ["That's everything I need on your products.", "Next, your landing page."],
    nextUp: "Landing page",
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
      "Your landing page analysis is ready. It rates the page on speed, clarity and the things that make people leave, then lists what to fix in order.",
      "Open Landing page to see the results.",
    ],
    card: {
      kind: "task",
      task: "landing",
      label: "Open my landing page read",
      feature: "landing",
    },
    debrief: [
      "View your page analysis to the left.",
      "This one was a general read to show you an example. When you build a campaign I'll analyze the page again for that specific product and offer.",
    ],
    nextUp: "Integrations",
  },

  meta: {
    lines: [
      "This is where you connect the tools you already use. Meta is the one I can't do this job without.",
      "Connecting it gives me your ad account and your pixel. I need the ad account to see spend and results, and the pixel to know which ads actually produce sales. It's also how a campaign gets launched after you approve it.",
      "Connect it and I'll show you what's on the account.",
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
  },

  /**
   * ⚠️ THE ONLY STEP WITH COPY THAT DEPENDS ON WHAT WE FOUND, so the sentences
   * live here as fragments and TutorialStepBlock assembles them. Keeping them in
   * the copy file is the point: the alternative is prose inlined in a component,
   * which is where product copy goes to rot.
   */
  campaigns: {
    lines: ["Meta is connected, and I can see your ad account now."],
    found: {
      pixel: "Your pixel:",
      noPixel: "No pixel detected on that account. Set up your Meta pixel for accurate tracking.",
      // Assembled as "Found 2 campaigns on that ad account:" — the list follows.
      campaignsSome: "on that ad account:",
      campaignsNone: "There are no campaigns on that account yet, so we get to start clean.",
      // "and 3 more" — the count is filled in by TutorialStepBlock.
      more: "and %n more",
    },
    after: [
      "Last one: Campaigns. Every campaign on your ad account shows up here, whether I built it or you did.",
      "Open Campaigns to have a look.",
    ],
    card: {
      kind: "task",
      task: "campaigns",
      label: "Open Campaigns",
      feature: "campaigns",
    },
    debrief: [
      "That's Campaigns. Each one shows what it's spending and what it's bringing back, and you can open any of them for the detail or ask me to analyze it.",
      "It's also where a new campaign gets built and launched, once you've approved the plan.",
    ],
  },

  unlock: {
    lines: [
      "That's the tour. I now know what you sell, how your page performs, and what's on your ad account.",
      "Two ways to work together from here:",
    ],
    bullets: [
      "Just ask me to do things or in chat, and I open the respective panel so you can review my work.",
      "Or do it yourself in the panels and ask me questions along the way. Same tools, more clicks.",
    ],
    after: [
      "You can ask for one off things, like create a single ad. Or ask for a whole campaign draft and i'll strategize, draft, and create the ads for you in one shot. You'll be able to review all my work before anything ever goes live.",
    ],
    /**
     * ⚠️ ITS OWN KEY BECAUSE IT RETIRES, AND THE LINES AROUND IT DO NOT. The
     * transcript stays in the chat library forever, so once the gate is off this
     * would sit there telling the owner to unlock something already open, two
     * inches above Blot congratulating them for having done it. TutorialStepBlock
     * drops it on completion. It is NOT the last entry of `after` for the reason
     * that file's override note gives: nothing may index into a shape the copy is
     * free to change.
     */
    cta: "Click the message box in the chat below to unlock your agent Blot! THen we can build a test ad and campaign together to see how we can work together.",
    card: { kind: "unlock", task: "unlock" },
  },
};

/**
 * What Blot says once the gate is off. Rendered under the last step rather than
 * as a step of its own, because there is nothing left to do to it.
 */
export const TUTORIAL_OUTRO = {
  lines: [
    "Congratulations. That's the tour done, and your agent Blot is unlocked.",
    "I've put a few things to try first below. Work through them and you'll get a feel for how I run your ads. Ask me anything at any point.",
  ],
};

/**
 * ⚠️ ONE TITLE FOR BOTH PLACES THE TASKS APPEAR, because they are the same box.
 * The preview inside the last step animates into the dock above the composer on
 * unlock (a shared `layoutId` — see TutorialTasksDock), and a card that changes
 * its own heading mid-flight reads as two different boxes swapping rather than
 * one moving.
 */
export const TUTORIAL_TASKS_TITLE = "Suggested things to test first";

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
    title: "Copy an ad",
    body: "The fastest way to get an ad you actually like.",
    signal: "ad_copied",
    steps: [
      "Open Creatives from the menu on the left",
      "Pick an ad template or a competitor ad you like",
      "Send it to chat, tag your product with @, and tell me the angle",
    ],
  },
  {
    id: "draft_campaign",
    title: "Draft a campaign",
    body: "A full plan to read before a penny is spent.",
    signal: "first_campaign_created",
    /**
     * ⚠️ THE "@" IS LAST SO THE PRODUCT PICKER OPENS ON ARRIVAL. parseInput only
     * fires the picker when nothing follows the trigger, so the owner lands in the
     * composer with their catalog already open and one thing to choose. A campaign
     * for an unnamed product is the first question Blot would have to ask anyway.
     */
    prompt: "Create a campaign for me with a $100/day budget for @",
    promptLabel: "Use this prompt",
  },
  /**
   * ⚠️ `requires` HIDES THIS ENTIRELY RATHER THAN CAVEATING IT. "Analyze a
   * campaign you are running" is not advice to somebody with no campaigns, and
   * the body used to carry the caveat ("only if you already have one") because
   * the gate did not work — TutorialUnlockCard read a DB flag that only knows
   * about campaigns Blot built, so an owner with a full Meta account was told
   * they had none. It now resolves against the live Meta count, so the item is
   * simply absent when it does not apply and the caveat is gone.
   */
  {
    id: "analyze_campaign",
    title: "Analyze a campaign you are running",
    body: "I tell you what is working and what to change.",
    signal: "campaign_analyzed",
    prompt: "Analyze my most recent campaign for me.",
    promptLabel: "Use this prompt",
    requires: "hasCampaigns",
  },
];
