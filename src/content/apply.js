/**
 * Everything the /apply page claims, in one file.
 *
 * ⚠️ THIS PAGE MAKES A FINANCIAL OFFER TO STRANGERS, which is a different kind
 * of copy from the rest of the site. "We spend $3,000 and you repay it only if
 * it works" is a term, not a tagline, and every sentence below that touches
 * money, duration or ownership is one somebody could hold us to. Four of them
 * are marked UNCONFIRMED: they are the mechanics the owner has not yet fixed,
 * and they need a decision before this page carries traffic.
 *
 * ⚠️ THE READER ALREADY RUNS ADS. This is the same owner-operator the rest of
 * the site is written for (see CLAUDE.md), and their first reaction to a free
 * $3,000 is "what's the catch". So the catch is stated on the page, above the
 * form, in the same size as the offer. A giveaway that hides its terms until
 * after the form reads like a lead magnet, and this reader has filled in enough
 * of those to recognise one.
 *
 * ⚠️ ONE WINNER. Every count on this page has to agree with that, including the
 * FAQ. If it ever becomes three, `SPOTS` is not the only line to change.
 */

/** The route. Referenced by the footer link, the sitemap and the JSON-LD. */
export const APPLY_PATH = "/apply";

/**
 * Is the giveaway launched?
 *
 * ⚠️ FLIPPING THIS ONE BOOLEAN IS THE ENTIRE LAUNCH, and that is why it exists
 * rather than three separate edits. Hiding the footer link alone would NOT have
 * kept this private: the sitemap submits /apply to Google directly, so the page
 * would have been crawled, indexed and served in search results while looking
 * unlaunched to anyone reading the site. "Not linked" and "not discoverable" are
 * different things, and only the second one is what unlaunched means.
 *
 * false hides all three at once:
 *   - the footer link (components/features/landing/Footer)
 *   - the sitemap entry (app/sitemap.js)
 *   - and it adds noindex/nofollow to the page (app/apply/page.jsx)
 *
 * ⚠️ THE ROUTE STAYS REACHABLE EITHER WAY. /apply is still in middleware's
 * publicRoutes and still renders, so the URL can be sent to someone for review.
 * This controls discovery, not access. Anyone who has the link can open it.
 *
 * ⚠️ noindex IS NOT RETROACTIVE. If this page is ever live long enough to be
 * indexed, flipping this back to false asks Google to drop it but does not
 * un-publish it instantly. Decide before promoting, not after.
 */
export const APPLY_IS_LIVE = false;

/** How many businesses get funded. Drives the scarcity copy and the FAQ. */
export const SPOTS = 1;

/** Monthly ad spend we fund, in whole dollars. */
export const MONTHLY_SPEND = 3000;

export const APPLY = {
  meta: {
    title: "We'll spend $3,000 a month on your ads | Blot",
    description:
      "Blot is funding $3,000 a month of Meta ad spend for one US product business and running the ads end to end. You repay nothing unless the ads make money. Apply in two minutes.",
  },

  hero: {
    eyebrow: `${SPOTS} business. $${MONTHLY_SPEND.toLocaleString()} a month.`,
    /**
     * ⚠️ THE NUMBER AND THE TERM IN ONE SENTENCE, deliberately. Splitting them
     * across a headline and a subhead means the reader spends the gap between
     * them assuming the worst, and the worst thing they assume is worse than
     * what we are actually asking for.
     */
    title: "We will spend $3,000 a month on ads for your business",
    sub: "You pay none of it back unless the ads make you money. In exchange, we get to tell the story of what happened.",
    /** The two hard gates, said before anyone starts typing. */
    gates: ["US based business", "You sell a product, not a service"],
    cta: "Apply now",
  },

  /**
   * The trade, in two columns. ⚠️ WHAT WE ASK FOR IS THE SAME SIZE ON SCREEN AS
   * WHAT WE GIVE. This is the section that decides whether the page reads as an
   * offer or as bait.
   */
  trade: {
    giveTitle: "What you get",
    give: [
      {
        title: `$${MONTHLY_SPEND.toLocaleString()} a month in ad spend`,
        body: "Our money in your ad account, not a discount on ours.",
      },
      {
        title: "Blot runs the whole thing",
        body: "Strategy, audiences, budgets, creative, copy, and the read on what the numbers mean. The same work an agency charges $3k a month to do.",
      },
      {
        title: "You approve everything",
        body: "Nothing goes live, changes budget or gets killed without you saying yes. Your ad account, your brand, your call.",
      },
      {
        /**
         * ⚠️ UNCONFIRMED — the exact repayment mechanic. "Unless we make money"
         * needs a definition (profit? revenue? a ROAS floor? measured over what
         * window, attributed how?) before this page is promoted. The line below
         * is honest about there being a written agreement precisely so the page
         * is not the agreement.
         */
        title: "You repay nothing if it does not work",
        body: "If the ads do not make you money, you owe us nothing and you keep everything we built. If they do, we agree the split in writing before a single dollar is spent.",
      },
    ],
    askTitle: "What we ask",
    ask: [
      {
        title: "Let us publish what happened",
        body: "The numbers, the creative, the decisions, and the parts that did not work. Good result or bad, we write it up and put our name on it.",
      },
      {
        title: "Let us learn from it",
        body: "What we learn running your account trains Blot, so the next business it works for starts smarter than this one did.",
      },
      {
        title: "Give us the access to do the job",
        body: "Your Meta ad account, your product information, and honest numbers on what a sale is actually worth to you. We cannot budget against a margin we are guessing at.",
      },
      {
        title: "Answer the phone",
        body: "We need decisions inside a day or two, not a week. The whole point is to move faster than an agency, and that only works both ways.",
      },
    ],
  },

  /** The eligibility gates, with the reasoning. Stating why is what stops the requirements reading as arbitrary. */
  requirements: {
    title: "Who this is for",
    items: [
      {
        title: "You are based in the United States",
        body: "We are funding spend in one currency and one set of ad rules so the case study means something. Everywhere else, next time.",
      },
      {
        title: "You sell a product",
        body: "Physical or digital, either is fine. Service businesses are out this round because the result would rest on your close rate rather than on the ads, and that is not a case study about advertising.",
      },
      {
        title: "You are already selling",
        body: "This is money on top of a business that works, not money to find out whether one could. If you have never sold the thing, we cannot tell whether the ads or the offer is what moved.",
      },
      {
        title: "You can handle the volume",
        body: "$3,000 a month of spend produces orders. Make sure you can ship them.",
      },
    ],
  },

  form: {
    title: "Apply",
    /** ⚠️ UNCONFIRMED — the review timeline. Set it or cut the sentence. */
    sub: "Two minutes. We read every one and reply either way.",
    submit: "Send my application",
    submitting: "Sending...",
    fields: {
      firstName: "First name",
      lastName: "Last name",
      email: "Email",
      phone: "Phone",
      website: "Website",
      arr: "Current revenue, last 12 months",
    },
    /**
     * ⚠️ THE THREE CHECKBOXES ARE THE RECORD, NOT DECORATION. Each one is stored
     * as its own column with a CHECK constraint, so an application that exists is
     * one where all three were ticked. See the migration.
     */
    confirms: {
      us: "My business is based in the United States",
      product: "I sell a product, not a service",
      caseStudy:
        "If we are picked, Blot can publish our results as a case study and learn from what happens in our account",
    },
    /** Under the button. Small, but it is the whole reason the checkboxes exist. */
    fine: "We only contact you about this. No list, no sequence.",
    success: {
      title: "We have got it",
      body: "We read every application ourselves. If you are a fit, you will hear from us at the address you gave.",
    },
  },

  /**
   * ⚠️ THE FAQ IS ALSO THE STRUCTURED DATA. These exact pairs are emitted as
   * FAQPage JSON-LD by the page, which is the one thing on this page with a real
   * chance of an organic impression. Keep the answers self-contained: a rich
   * result shows the answer without the page around it, so "see above" is
   * useless there.
   */
  faq: {
    title: "The obvious questions",
    items: [
      {
        q: "What is the catch?",
        a: "You let us write about it. We are building an AI that runs ad accounts, and a real account with real numbers is worth more to us than the $3,000. If the ads make money we agree a split in writing first. If they do not, you owe nothing.",
      },
      {
        q: "Whose ad account is it?",
        a: "Yours. We work inside your Meta ad account with your approval on every launch, budget change and shutdown. Nothing goes live without you saying yes, and you keep the account, the pixel data and the creative when it ends.",
      },
      {
        q: "What does 'you pay nothing unless we make money' mean?",
        a: "If the campaigns do not turn a profit, we absorb the ad spend and you owe us nothing. If they do, we agree the share and the terms in writing before any money is spent. Nothing is decided after the fact.",
      },
      {
        q: "Why product businesses only?",
        a: "In a service business, whether an ad worked depends on your close rate, your follow up speed and your sales call. Those are real, and they are not advertising. A product sale is a clean read on whether the ads did their job.",
      },
      {
        q: "Why the United States only?",
        a: "One currency, one set of Meta ad rules and one shipping reality make the case study comparable. Other countries are not out forever, just out of this round.",
      },
      {
        q: "What exactly gets published?",
        a: "What we spent, what came back, the creative we ran, the decisions we made and the ones we got wrong. We agree the business name and any revenue figures with you before anything goes out.",
      },
      {
        q: "Do I have to use Blot afterwards?",
        a: "No. There is no contract at the end and nothing turns into a subscription. If you want to keep going you can, and if you want to take the account and run it yourself that is the expected outcome.",
      },
      {
        q: `How many businesses are you doing this for?`,
        a: `${SPOTS === 1 ? "One" : SPOTS}. That is the whole point. Spread across ten accounts this would be a marketing stunt, and on one account it is enough money to actually find out what Blot can do.`,
      },
    ],
  },
};

/**
 * Revenue bands for the form.
 *
 * ⚠️ BANDS, NOT A NUMBER FIELD, and it is a conversion decision rather than a
 * lazy one. Asking a stranger to type their exact annual revenue into a public
 * form is where applications die, and this offer only needs to tell a $2m
 * business from a $50k one. See the column comment in the migration.
 *
 * The bands are cut around the reader this product is for: $50k-$200k a month is
 * $600k-$2.4m a year, so the middle three are where a good applicant lands and
 * the outer two exist to identify the ones who are not a fit yet.
 *
 * ⚠️ THE `value` STRINGS ARE STORED IN THE DATABASE. Renaming one orphans every
 * row already written under the old key.
 */
export const ARR_BRACKETS = [
  { value: "under_100k", label: "Under $100k" },
  { value: "100k_500k", label: "$100k to $500k" },
  { value: "500k_1m", label: "$500k to $1M" },
  { value: "1m_3m", label: "$1M to $3M" },
  { value: "3m_10m", label: "$3M to $10M" },
  { value: "over_10m", label: "Over $10M" },
];

/** Server-side allowlist. The form and the API check the same set. */
export const ARR_VALUES = ARR_BRACKETS.map((b) => b.value);

/** Bracket key back to something a human reading the notification email can parse. */
export const arrLabel = (value) =>
  ARR_BRACKETS.find((b) => b.value === value)?.label || value || "Not given";
