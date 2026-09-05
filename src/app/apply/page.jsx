import { ApplyPage } from "@/components/features/apply";
import { APPLY, APPLY_PATH, APPLY_IS_LIVE } from "@/content/apply";

/**
 * ⚠️ FORCE-DARK, SAME AS THE LANDING PAGE, /start, /signup AND /tools, and for
 * the same reason. This is a marketing surface: the dark page is the brand's
 * first impression and a returning customer's saved platform theme must not
 * change what a stranger arriving from an ad sees. The script runs before first
 * paint so the page never flashes light and repaints, and it lives here rather
 * than in the root layout, which is shared with /auth, /blog and /admin.
 * ApplyPage re-asserts it on mount to cover client-side navigation.
 */
const forceDarkScript = `document.documentElement.classList.add('dark');`;

/**
 * ⚠️ `alternates.canonical` IS THE ONE PIECE OF SEO HERE THAT ACTUALLY MATTERS,
 * because this page is going to be linked with tracking parameters on the end of
 * it from every channel at once. Without a canonical, /apply?utm_source=ig and
 * /apply?fbclid=... are separate URLs to a crawler, and whatever authority the
 * page earns is split across a dozen of them. metadataBase is set in the root
 * layout, so the relative path resolves to https://www.blot.dev/apply.
 */
export const metadata = {
  title: APPLY.meta.title,
  description: APPLY.meta.description,
  alternates: { canonical: APPLY_PATH },
  /**
   * ⚠️ THE THIRD LOCK, AND THE ONLY ONE THAT STOPS A CRAWLER THAT ALREADY KNOWS
   * THE URL. Hiding the footer link removes the path in, and dropping the
   * sitemap entry stops us submitting it, but neither helps once someone shares
   * the link publicly or a crawler picks it up from a referrer. noindex is what
   * makes an unlaunched page stay out of search regardless of how it was found.
   *
   * ⚠️ nofollow RIDES ALONG so the page does not pass authority onward while it
   * is not meant to exist. Both lift together when APPLY_IS_LIVE flips.
   */
  robots: APPLY_IS_LIVE ? undefined : { index: false, follow: false },
  openGraph: {
    title: APPLY.meta.title,
    description: APPLY.meta.description,
    url: APPLY_PATH,
    siteName: "Blot",
    type: "website",
    // Card comes from ./opengraph-image.js. Next injects og:image automatically.
  },
  twitter: {
    card: "summary_large_image",
    title: APPLY.meta.title,
    description: APPLY.meta.description,
  },
};

/**
 * Structured data.
 *
 * ⚠️ FAQPage IS THE ONLY SCHEMA HERE WITH A REAL CHANCE OF AN IMPRESSION, which
 * is why the FAQ is eight genuine questions rather than three. Google shows FAQ
 * rich results for pages that answer things people actually ask, and "what is the
 * catch" is a real query shape for an offer like this one.
 *
 * ⚠️ NO Offer OR Product SCHEMA, DELIBERATELY. Those describe something for sale
 * at a price, and marking up a giveaway as a $0 product is the kind of thing that
 * earns a structured-data penalty rather than a rich result. WebPage plus FAQPage
 * describes what this actually is.
 *
 * ⚠️ THE ANSWERS ARE THE SAME STRINGS THE PAGE RENDERS. Structured data that does
 * not match the visible page is a manual-action risk, so both read from
 * content/apply.js and there is no second copy to drift.
 */
function structuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `https://www.blot.dev${APPLY_PATH}#page`,
        url: `https://www.blot.dev${APPLY_PATH}`,
        name: APPLY.meta.title,
        description: APPLY.meta.description,
        isPartOf: { "@type": "WebSite", name: "Blot", url: "https://www.blot.dev" },
        about: {
          "@type": "Organization",
          name: "Blot",
          url: "https://www.blot.dev",
          description: "AI creative strategist and media buyer for Meta ads.",
        },
      },
      {
        "@type": "FAQPage",
        "@id": `https://www.blot.dev${APPLY_PATH}#faq`,
        mainEntity: APPLY.faq.items.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}

export default function Apply() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      {/* JSON-LD. The content is our own constant, never user input, so there is
          nothing here to escape — but keep it that way: interpolating anything a
          visitor typed into this block is script injection into every page view. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData()) }}
      />
      <ApplyPage />
    </>
  );
}
