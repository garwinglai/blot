/**
 * Every word Blot says before someone has an account.
 *
 * ⚠️ There is no model behind /start. The visitor picks from closed choices and
 * every line they read is one of these, so an unauthenticated page never exposes
 * a model endpoint.
 *
 * ⚠️ onboarding_leads.transcript stores event ids, and these lines are replayed
 * against them at render time. Editing a string reaches people mid-flow.
 * Renaming a key is the breaking change.
 *
 * House rules: no em dashes, no semicolons, plain language. Nothing here may
 * promise something Blot has not done, or a number we could not show our work on.
 *
 * Third grade reading level means sentence shape: one idea per sentence, short
 * common words, active voice, about a dozen words at most. It does not mean
 * defining their own trade. This reader knows what a pixel, a margin and a cost
 * per purchase are, and their words stay.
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
 * "How did you find Blot" is last because it is the only one purely for us.
 * The first two shape what Blot recommends.
 *
 * The option lists come from surveyOptions.js so onboarding and account answers
 * share one vocabulary.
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
   * After the last survey answer. It asks for nothing and says nothing about
   * timing. "Still reading" belongs in `waiting`, since a slow survey can finish
   * after the read does and this line fires on the third answer either way.
   */
  surveyDone: ["Thanks. That is all I need from you."],

  /**
   * The survey is done and the analysis is still running.
   *
   * The only line that claims the read is unfinished, because `needsWaiting`
   * appends its event only when no ANALYSIS_READY has landed.
   */
  waiting: "I am still reading your site. Want to ask me anything while I finish?",

  /**
   * While Blot is finding the site, before the split screen exists.
   *
   * ⚠️ Every line is a real step, in the order it happens: fetch the address,
   * scrape the homepage, capture it, then run a model over the words. No invented
   * progress. LookingForSite holds on the last line rather than looping.
   */
  looking: [
    "Finding your site.",
    "Opening your homepage.",
    "Taking a picture of it.",
    "Reading how you talk about what you sell.",
    "Working out what business this is.",
  ],

  /**
   * The curated question card. The answers are claims and they have to be true.
   */
  questions: {
    prompt: "Anything you want to know?",

    /**
     * A sentence or two, then a list. The bullets carry the concrete specifics
     * that make an answer checkable.
     *
     * Each entry is its own message, revealed a beat apart, and is either a
     * string or `{ text, bullets }`. buildConversation carries `bullets` onto the
     * message and Transcript renders them as a list.
     *
     * No names the reader might not know. A credential they must already
     * recognise tells everyone else the answer was not written for them.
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
     * Used when the landing page switch is off. No audit is ever written then, so
     * `brandOnly` would apologise for a page Blot never tried to open.
     * See landingPageEnabled.js.
     */
    brandNoPage: "Your brand audit is done.",
    /**
     * The first thing after the read is an invitation to look at it, not a
     * request. It names only what is actually on the left, since the landing page
     * switch removes the page tab.
     */
    review: LANDING_PAGE_ENABLED
      ? "Have a look on the left. Your brand kit is there, plus what I found on your page."
      : "Review your brand profile on the left.",
    /**
     * Only when the three questions are still sitting there unanswered.
     *
     * The read lands whether or not they answered, so this says the questions
     * are not a gate. It names what the answers are for rather than asking again.
     */
    surveyOpen:
      "The questions above are still open. They help me give better advice, but they are not in your way.",
    cta: "Finish signing up",

    /**
     * The chat's own version of the wall, on the finish card. It sells more of
     * the conversation, not the report, which is why it is not `wall.pending`.
     *
     * ⚠️ FinishSignupCard renders a comma and BlotMark after this string, so it
     * reads "...the advertising mastermind, [mark]". Keep punctuation off the end.
     */
    nextStep: "Sign up to chat with the advertising mastermind",
  },

  /**
   * What the wall says, on the card that holds the door.
   *
   * It names what is behind it with the real count from the audit, not "see
   * more". First person, like every other line Blot says.
   *
   * The zero case is a real result, not a failure, and must not read as one.
   */
  wall: {
    some: (n) =>
      n === 1
        ? "I found 1 way to improve your site. Finish signing up to see it."
        : `I found ${n} ways to improve your site. Finish signing up to see them. I rank them by what they cost you.`,
    none: "Nothing on your page needs fixing right now. Finish signing up and the full read is yours.",
    /**
     * ⚠️ Used before signup, when the page has been measured but not read.
     * It cannot borrow `none`, which would claim a read Blot has not done.
     *
     * It ties the read to each campaign rather than selling a page checker, and
     * leaves "finish signing up" to the button underneath.
     *
     * ⚠️ Never claim to measure their conversion rate. Blot has no access to their
     * analytics. leadScript.test.js guards this.
     */
    pending:
      "See the rest inside the app. Blot reads your landing pages closely for every campaign you run. It looks for what stops people from buying.",
    /**
     * The brand kit's walled section, Business Context. It names what was found
     * from the counts leadStore.toPublicBrand sends (never the content), so the
     * wall has a shape. Nothing found still says what the section is for.
     */
    context: ({ value_props: props, voice_examples: voice }) => {
      const found = [
        props && `${props} ${props === 1 ? "selling point" : "selling points"}`,
        voice && `${voice} ${voice === 1 ? "line" : "lines"} in your own words`,
      ].filter(Boolean);
      if (!found.length) {
        return "This is what I know about your business. Finish signing up and I read your site in depth.";
      }
      return `I found ${found.join(" and ")}. Finish signing up and I read your site in depth.`;
    },
  },

  /** Both halves failed. Rare, and it must not pretend otherwise. */
  failed: [
    "I could not get a good read on your site. It may be blocking bots. Or it may have been down when I looked.",
    "Sign up anyway. You can point me at it again from inside. There I can try a few more ways in.",
  ],
};
