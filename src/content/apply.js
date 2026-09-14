/**
 * Everything the /apply page claims, in one file.
 *
 * ⚠️ This page makes a financial offer. Every sentence that touches money,
 * duration or ownership is a term somebody could hold us to. Lines marked
 * UNCONFIRMED need a decision before this page carries traffic.
 *
 * The reader already runs ads and asks "what's the catch", so the catch is
 * stated above the form, the same size as the offer.
 *
 * ⚠️ One winner. Every count on the page, including the FAQ, has to agree with
 * that. `SPOTS` is not the only line to change if it grows.
 */

/** The route. Referenced by the footer link, the sitemap and the JSON-LD. */
export const APPLY_PATH = "/apply";

/**
 * Is the giveaway launched? Flipping this one boolean is the entire launch.
 *
 * false hides the page from discovery in all three places at once:
 *   - the footer link (components/features/landing/Footer)
 *   - the sitemap entry (app/sitemap.js)
 *   - noindex/nofollow on the page (app/apply/page.jsx)
 *
 * Hiding only the footer link is not enough, since the sitemap submits /apply
 * to Google directly.
 *
 * ⚠️ This controls discovery, not access. /apply stays in middleware's
 * publicRoutes, so anyone with the link can open it.
 *
 * ⚠️ noindex is not retroactive. Once indexed, flipping back to false asks
 * Google to drop the page but does not remove it instantly.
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
     * The number and the term stay in one sentence. Split across headline and
     * subhead, the reader assumes a worse catch than the real one.
     */
    title: "We will spend $3,000 a month on ads for your business",
    sub: "You pay none of it back unless the ads make you money. In exchange, we get to tell the story of what happened.",
    /** The two hard gates, said before anyone starts typing. */
    gates: ["US based business", "You sell a product, not a service"],
    cta: "Apply now",
  },

  /**
   * The trade, in two columns. What we ask for is the same size on screen as
   * what we give, so the page reads as an offer and not as bait.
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
         * ⚠️ UNCONFIRMED: the exact repayment mechanic. "Unless we make money"
         * needs a definition (profit, revenue or a ROAS floor, over what window,
         * attributed how) before this page is promoted. The copy points to a
         * written agreement so the page is not the agreement.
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
    /** ⚠️ UNCONFIRMED: the review timeline. Set it or cut the sentence. */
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
     * Each checkbox is stored as its own column with a CHECK that it is true, so
     * an application that exists is one where all three were ticked.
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
   * ⚠️ These pairs are also emitted as FAQPage JSON-LD. Keep each answer
   * self-contained, since a rich result shows it without the page around it.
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
 * Bands, not a number field. Asking a stranger for exact revenue loses
 * applications, and the offer only needs to tell a $2m business from a $50k one.
 * $50k-$200k a month is $600k-$2.4m a year, so good applicants land in the
 * middle bands.
 *
 * ⚠️ The `value` strings are stored in the database. Renaming one orphans every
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
