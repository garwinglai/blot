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
 *
 * ⚠️ THIRD GRADE READING LEVEL. Owner's call 2026-09-10. One idea per sentence,
 * short common words, active voice, and a full stop wherever a comma was doing a
 * conjunction's job. A sentence that runs past about a dozen words gets split.
 *
 * ⚠️ THAT IS ABOUT SENTENCE SHAPE, NOT ABOUT TALKING DOWN, AND THE DIFFERENCE IS
 * THE WHOLE RULE. It does NOT mean explaining their own trade back at them: this
 * reader knows what a pixel, a margin and a cost per purchase are, and defining
 * one would break the rule directly above this. Their words stay. The long
 * clause-stacked sentences around those words are what goes. "It researches your
 * market, works out who to target and what to spend, writes the copy and the
 * hooks" says four things in one breath, and the fix is four sentences, not
 * simpler subject matter.
 */

import {
  ACQUISITION_SOURCES,
  ADS_MANAGED_BY,
  MONTHLY_AD_BUDGETS,
} from "@/lib/onboarding/surveyOptions";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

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
    title: "How much do you want to spend on ads each month?",
    // Says what the answer BUYS them. A question that explains why it is being
    // asked gets a truer answer than one that just asks.
    subtitle: "This helps me set your budget. You can change it any time.",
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
    "While I read, here are three quick questions.",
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
  surveyDone: ["Thanks. That is all I need from you."],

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
  waiting: "I am still reading your site. Want to ask me anything while I finish?",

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

    /**
     * ⚠️ A SENTENCE OR TWO, THEN A LIST. These used to be four paragraphs each,
     * on the reasoning that a stranger deciding whether this thing can think
     * needs evidence rather than a slogan. The evidence was right; the shape was
     * wrong. Twelve lines of prose in a chat column is what people skim past, so
     * the claim never got read at all. Owner's call 2026-09-10: say it short and
     * let the list carry the specifics.
     *
     * ⚠️ THE BULLETS ARE STILL THE CONCRETE HALF. "It does strategy and
     * creative" is true and says nothing. Naming the actual things — the pixel,
     * the daily read, five headlines — is what makes an answer checkable. The
     * cut was to the connective prose around them, not to the specifics.
     *
     * ⚠️ EACH ENTRY IS ITS OWN MESSAGE, revealed a beat apart, and an entry is
     * either a string or `{ text, bullets }`. buildConversation carries
     * `bullets` onto the message; Transcript renders them as a list. A plain
     * string still works.
     *
     * ⚠️ NO NAMES THE READER MIGHT NOT KNOW. An earlier version cited Ogilvy and
     * Schwartz by name. Half this audience has never read either, and a
     * credential you have to already recognise is not a credential, it is a
     * shibboleth — it tells the people who do not know it that the answer was
     * not written for them.
     */
    items: [
      {
        id: "what_blot_does",
        q: "What can Blot do?",
        a: [
          {
            text: "Everything you can expect from an ad agency.",
            bullets: [
              "Builds your campaigns.",
              "Writes copy and create images.",
              "Monitors and analyzes campaign performance for you.",
            ],
          },
        ],
      },
      {
        id: "how_to_use",
        q: "How do I use it?",
        a: [
          {
            text: "Just ask me in chat. For example:",
            bullets: [
              "\u201cBuild a campaign for my product @sneakers.\u201d",
              "\u201cWhy did my cost per purchase jump last week?\u201d",
              "\u201cMake three more versions of this ad.\u201d",
              "\u201cCopy this competitors ad for me.\u201d",
            ],
          },
        ],
      },
      {
        id: "how_to_best_use",
        q: "How do I get the most out of Blot?",
        a: [
          "Treat Blot like a 24/7 professional agency at your service. Also, the more I know about your business, the better I am. We'll walk through a tutorial after this to set up your brand profile correctly.",
        ],
      },
    ],
  },

  /** The analysis finished. The one moment the whole flow is built around. */
  ready: {
    both: "Your brand audit is done. ",
    brandOnly: "Done with your brand. I could not open your landing page, so that half is missing.",
    pageOnly:
      "Done with your landing page. I could not read enough of your site to build your brand profile.",
    /**
     * ⚠️ THIS EXISTS BECAUSE `brandOnly` IS AN APOLOGY, AND AN APOLOGY FOR WORK
     * WE CHOSE NOT TO DO IS A LIE. With the landing page switch off nothing ever
     * writes an audit, so `event.audit` is false for everyone and readyLine fell
     * straight through to `brandOnly` — telling every single visitor "I could
     * not open your landing page" about a page Blot never tried to open, at the
     * exact moment the flow is asking them to trust it. There is no missing
     * half when there was never a second half. See landingPageEnabled.js.
     */
    brandNoPage: "Your brand audit is done.",
    /**
     * ⚠️ THE FIRST THING AFTER THE READ IS AN INVITATION TO LOOK AT IT, NOT A
     * REQUEST. Everything free is already on the left and most of it is real
     * work. Asking for anything before pointing at that wastes the one moment
     * the visitor has proof rather than promises.
     */
    // ⚠️ IT NAMES ONLY WHAT IS ACTUALLY ON THE LEFT. The page half is a whole
    // tab that the switch removes, and pointing at a tab that is not there is
    // the same false claim as `brandOnly` above, one line later.
    review: LANDING_PAGE_ENABLED
      ? "Have a look on the left. Your brand kit is there, plus what I found on your page."
      : "Review your brand profile on the left.",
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
    surveyOpen:
      "The questions above are still open. They help me give better advice, but they are not in your way.",
    /**
     * ⚠️ `connect` LIVED HERE AND WENT WITH THE CARD, 2026-08-31. It read "one
     * more thing, connect your accounts" — an ask with nothing behind it once
     * the Connect Meta / Connect Shopify card was removed, because neither could
     * ever connect anything before signup. Asking for something the page cannot
     * accept is worse than not asking.
     */
    cta: "Finish signing up",

    /**
     * The chat's own version of the wall, on the finish card.
     *
     * ⚠️ IT SELLS THE CONVERSATION, NOT THE REPORT, AND THAT IS WHY IT IS NOT
     * `wall.pending`. The panel's wall is about the page and sits under a speed
     * reading. This lands at the end of a chat, so what it is offering is more of
     * the chat — the thing the visitor has just spent a minute using and is
     * already the primary surface of the product.
     *
     * ⚠️ THE MARK IS RENDERED, NOT NAMED, WHICH IS WHY THIS STRING STOPS SHORT.
     * FinishSignupCard appends BlotMark after it, so the sentence resolves as
     * "...the advertising mastermind, [mark]". Keep the trailing comma off: the
     * component owns the punctuation around the logo.
     *
     * ⚠️ THE CARD USED TO SHOW `wall.none` HERE — "Nothing on your page needs
     * fixing right now" — to every single visitor, because the finding count is
     * always zero now. Blot was telling people their page was clean without
     * having looked at it.
     */
    nextStep: "Sign up to chat with the advertising mastermind",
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
        ? "I found 1 way to improve your site. Finish signing up to see it."
        : `I found ${n} ways to improve your site. Finish signing up to see them. I rank them by what they cost you.`,
    none: "Nothing on your page needs fixing right now. Finish signing up and the full read is yours.",
    /**
     * ⚠️ THE COMMON CASE NOW, AND IT CANNOT BORROW EITHER LINE ABOVE. Both of
     * those report on a read that already happened — one found things, one found
     * nothing. Before signup the page has been MEASURED and not read, so
     * "nothing needs fixing" would be a claim about work Blot has not done, on
     * the one card whose whole job is being straight about what is behind it.
     * That exact line shipped for a day and said it to every visitor.
     *
     * ⚠️ IT TIES THE READ TO A CAMPAIGN RATHER THAN SELLING A PAGE CHECKER, and
     * that is the owner's framing and the better one. Anyone can run a page
     * audit. Doing it per campaign, as part of strategy, against the traffic that
     * campaign will actually send, is the failure this audience has paid for
     * before and cannot see from inside Ads Manager.
     *
     * ⚠️ IT DOES NOT SAY "FINISH SIGNING UP". The button underneath says that,
     * and a line repeating its own button reads as a page shouting.
     *
     * ⚠️ "CONVERSION", NOT "CONVERSION RATE", AND THE GUARD IN leadScript.test.js
     * IS WHY. Blot measures load speed with Google's number and JUDGES conversion
     * design — it cannot see anyone's conversion rate, because that needs their
     * analytics and we never have them. Naming the rate is a promise to measure
     * something we cannot, in front of the one reader most likely to check.
     * Optimising FOR conversion is the true version and the same claim.
     */
    pending:
      "See the rest inside the app. Blot reads your landing pages closely for every campaign you run. It looks for what stops people from buying.",
  },

  /** Both halves failed. Rare, and it must not pretend otherwise. */
  failed: [
    "I could not get a good read on your site. It may be blocking bots. Or it may have been down when I looked.",
    "Sign up anyway. You can point me at it again from inside. There I can try a few more ways in.",
  ],
};
