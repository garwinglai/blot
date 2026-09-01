/**
 * Every word Blot says before someone has an account.
 *
 * ⚠️ THIS FILE IS THE WHOLE CONVERSATION. There is no model behind /start — the
 * visitor cannot type, and every line they read is one of these. That is the
 * deliberate trade: a free-text box on an unauthenticated page is a model
 * endpoint anyone can point a script at, and everything the conversation needs
 * to do is a closed set of choices anyway. See docs/ONBOARDING-FIRST-PLAN.md §3.
 *
 * ⚠️ THE SENTENCES ARE NOT STORED WITH THE ANSWERS. onboarding_leads.transcript
 * holds event ids, and these lines are replayed against them at render time. So
 * a typo fixed here is fixed for everyone, including the people who are mid-flow
 * right now. Renaming a KEY is the breaking change, not editing a string.
 *
 * ⚠️ HOUSE RULES, AND THIS READER ESPECIALLY. No em dashes, no semicolons, no
 * jargon, plain language (CLAUDE.md). The reader is an owner-operator who
 * already runs Meta ads and is actively shopping, so anything that explains CTR
 * at them reads as a toy. Nothing here may promise something Blot has not done
 * yet: no conversion rate (we cannot measure theirs), no free trial (there is
 * not one), no number we could not show our work on.
 */

import {
  ACQUISITION_SOURCES,
  ADS_MANAGED_BY,
  MONTHLY_AD_BUDGETS,
} from "@/lib/onboarding/surveyOptions";

/**
 * The three survey questions, in the order the owner meets them.
 *
 * ⚠️ "HOW DID YOU FIND BLOT" IS LAST, ON PURPOSE (user's call). It is the only
 * one of the three that is purely for us. The first two shape what Blot
 * recommends, so they earn their place in a conversation the visitor is having
 * about their own business; asking our attribution question first would open the
 * relationship by taking something.
 *
 * The option lists are the EXISTING ones from surveyOptions.js. Two copies of
 * "how much do you spend" is how the onboarding answer and the account answer
 * drift into different vocabularies and stop being comparable.
 */
export const SURVEY_QUESTIONS = [
  {
    key: "adsManagedBy",
    title: "Who runs your ads today?",
    options: ADS_MANAGED_BY,
  },
  {
    key: "monthlyAdBudget",
    title: "How much do you plan to spend on ads each month?",
    // Says what the answer BUYS them. A question that explains why it is being
    // asked gets a truer answer than one that just asks.
    subtitle: "This shapes the budget Blot recommends. You can change it any time.",
    options: MONTHLY_AD_BUDGETS,
  },
  {
    key: "acquisitionSource",
    title: "Last one. How did you find Blot?",
    options: ACQUISITION_SOURCES,
    freeTextFor: "other",
    freeTextPlaceholder: "Where did you hear about us?",
  },
];

export const SCRIPT = {
  /** After they confirm the site is theirs. */
  confirmed: [
    "Great. I am reading your site now. It takes about a minute.",
    "While that runs, three quick questions. They change what I recommend, so it is worth the thirty seconds.",
  ],

  /**
   * After the last survey answer.
   *
   * ⚠️ IT ASKS FOR NOTHING, AND THAT IS THE POINT. The connect pitch used to
   * live here, which put a request for their Meta account on screen while the
   * analysis they came for was still running — a card asking for something
   * before Blot had given them anything. It moved to `ready.connect`, after the
   * read lands.
   *
   * ⚠️ IT ALSO SAYS NOTHING ABOUT TIMING. "I am still reading" belongs in
   * `waiting`, which is only appended when the analysis has genuinely not landed
   * yet. A slow survey can finish after the read does, and this line fires on
   * the third answer either way.
   */
  surveyDone: ["Thanks. That is everything I need from you."],

  /**
   * ⚠️ `integrations` AND `skipped` LIVED HERE AND WERE DELETED 2026-08-31. The
   * Connect Meta / Connect Shopify card is gone: a token needs an owner, so
   * neither button could connect anything before signup and both routed to the
   * signup form. Its own copy had to say so ("connecting needs an account, so
   * this is where signing up comes in"), which is the tell that it was a signup
   * CTA rather than a step. See EVENT.INTEGRATIONS in lib/onboarding/leadScript.
   */

  /**
   * The survey is done and the analysis is still running.
   *
   * ⚠️ THIS IS THE ONLY LINE THAT CLAIMS THE READ IS UNFINISHED, because it is
   * the only one gated on that being true — `needsWaiting` appends its event
   * only when no ANALYSIS_READY has landed. It points at the left column on
   * purpose: the checklist there is the thing actually moving, and a visitor
   * with nothing to do needs to be told where to look.
   */
  waiting: "I am still reading your site. You can watch it come in on the left. Anything you want to know while I finish?",

  /**
   * While Blot is finding the site, before the split screen exists.
   *
   * ⚠️ EVERY LINE IS A REAL STEP, IN THE ORDER IT ACTUALLY HAPPENS. Fetch the
   * address, scrape the homepage, capture it, then run a model over the words.
   * Invented progress is the easiest thing in the world to write here and the
   * fastest way to lose an owner who already runs ads: they wait ten seconds,
   * read four cheerful sentences about nothing, and conclude the product is a
   * wrapper. These describe the work, and the work is genuinely happening.
   *
   * ⚠️ IT HOLDS ON THE LAST LINE, IT DOES NOT LOOP. See LookingForSite. A list
   * that starts over says "stuck" more clearly than a spinner does.
   */
  looking: [
    "Finding your site.",
    "Opening your homepage.",
    "Taking a picture of it.",
    "Reading how you talk about what you sell.",
    "Working out what business this is.",
  ],

  /**
   * The curated question card. This is what replaced the model.
   *
   * ⚠️ THE ANSWERS ARE CLAIMS AND THEY HAVE TO BE TRUE. A stranger is deciding
   * whether this thing can think. "It depends" is a better answer than a
   * flattering one we cannot back.
   */
  questions: {
    prompt: "Anything you want to know?",
    items: [
      {
        id: "what_blot_does",
        q: "What can Blot actually do?",
        a: "It does the job an agency does. It picks who to target and what to spend, writes the ads and makes the pictures, then watches what happens and tells you what to kill, scale, or leave alone. You approve everything before it runs. Nothing goes live on its own.",
      },
      {
        id: "need_meta",
        q: "Do I need to connect Meta to try it?",
        a: "Not to look around. You need it before anything can actually run, because that is where the campaign gets created and where the results come from. You can connect it later from your settings.",
      },
      /**
       * ⚠️ THE COST QUESTION WAS REMOVED (user's call, 2026-08-30) AND ITS
       * ANSWER IS WHY IT COULD NOT SIMPLY BE LEFT. It said "you start free and
       * you do not need a card" and pointed at "a money back offer" on the
       * bi-annual plan. Both were wrong: the signup page promises a 7 day trial
       * (real since 2026-08-31), and the money-back challenge was retired and
       * deleted on 2026-09-01. A pricing answer that contradicts the page it
       * leads to is worse than no pricing answer.
       *
       * ⚠️ OLD TRANSCRIPTS ARE SAFE. buildConversation looks the id up in this
       * list and skips what it cannot find, so a visitor who already tapped it
       * mid-flow loses the exchange rather than crashing on it. No migration.
       */
      {
        id: "how_decides",
        q: "How do you decide what to recommend?",
        a: "From your numbers, not from a template. What you sell, what it costs you, what your ads have already done. Every recommendation comes with the reasoning attached, so you can check the thinking rather than take my word for it.",
      },
    ],
  },

  /** The analysis finished. The one moment the whole flow is built around. */
  ready: {
    both: "Done. I have read your brand and your landing page.",
    brandOnly: "Done with your brand. I could not get into your landing page, so that half is missing.",
    pageOnly: "Done with your landing page. I could not read enough of your site to build the brand profile.",
    /**
     * ⚠️ THE FIRST THING AFTER THE READ IS AN INVITATION TO LOOK AT IT, NOT A
     * REQUEST. Everything free is already on the left and most of it is real
     * work. Asking for anything before pointing at that wastes the one moment
     * the visitor has proof rather than promises.
     */
    review: "Have a look on the left. Your brand kit is there, and what I found on your page.",
    /**
     * Only when the three questions are still sitting there unanswered.
     *
     * ⚠️ IT EXISTS BECAUSE THE READ NOW LANDS WHETHER OR NOT THEY ANSWERED, and
     * without it the screen contradicts itself: Blot says it is done, a question
     * card is still waiting, and a signup button has appeared under it. A
     * visitor cannot tell from that whether the questions are a gate they have
     * to clear. This says they are not.
     *
     * ⚠️ IT SAYS WHAT THE ANSWERS ARE FOR RATHER THAN ASKING AGAIN. Repeating
     * the request at the moment we stop requiring it is how a skippable step
     * turns into a nag. Naming what they buy is the only honest reason to answer
     * them now.
     */
    surveyOpen: "The questions above are still open. They sharpen what I recommend, but they are not in your way.",
    /**
     * ⚠️ `connect` LIVED HERE AND WENT WITH THE CARD, 2026-08-31. It read "one
     * more thing, connect your accounts" — an ask with nothing behind it once
     * the Connect Meta / Connect Shopify card was removed, because neither could
     * ever connect anything before signup. Asking for something the page cannot
     * accept is worse than not asking.
     */
    cta: "Finish signing up",
  },

  /**
   * What the wall says, on the card that holds the door.
   *
   * ⚠️ IT NAMES WHAT IS BEHIND IT AND ATTACHES THE REAL NUMBER. "Sign up to see
   * more" is a bluff. The count came back with the audit, so this can say four
   * recommendations rather than "more" — and saying what ranks them ("what they
   * are costing you") is what separates a wall from a tease.
   *
   * ⚠️ FIRST PERSON, LIKE EVERY OTHER LINE BLOT SAYS. The rest of this file is
   * "I have read your brand", so "we found" would be a voice break on the one
   * card that has to feel like the same speaker.
   *
   * ⚠️ THE ZERO CASE IS NOT A FAILURE AND MUST NOT READ AS ONE. A clean page is
   * a real result, and the brand kit is still behind the wall.
   */
  wall: {
    some: (n) =>
      n === 1
        ? "I found 1 recommendation to improve your site. Finish signing up to see it."
        : `I found ${n} recommendations to improve your site. Finish signing up to see them, ranked by what they are costing you.`,
    none: "Nothing on your page needs fixing right now. Finish signing up and the full read is yours.",
  },

  /** Both halves failed. Rare, and it must not pretend otherwise. */
  failed: [
    "I could not get a proper read on your site. That usually means it is blocking automated visitors, or it was down when I looked.",
    "Sign up anyway and you can point me at it again from inside, where I can try a few more ways in.",
  ],
};
