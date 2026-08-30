"use client";

import Image from "next/image";
import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";

/**
 * Last campaign's ads with their funnels on the left, and Blot bringing the
 * conclusion back to the user on the right.
 *
 * ⚠️ THE THUMBNAILS SIZE OFF THE CARD TOO, NOT THE VIEWPORT, AND IT IS THE SAME
 * BUG WEARING A DIFFERENT HAT. On sm:/lg: they stayed 72px through the whole
 * 768-1023 range, where this card has already dropped to one column — so the
 * tallest, most cramped layout was also carrying the biggest pictures, and it
 * set the md reserve 60px above what anything else needed. Small when the box is
 * narrow, large when it is wide, regardless of what the window is doing.
 *
 * ⚠️ THE FIRST BUMP IS AT 500, THE SAME NUMBER AS THE COLUMN SPLIT, DELIBERATELY.
 * Setting it at 400 left a dead zone — card content 400-500, which is roughly a
 * 900px window — where the layout had already collapsed to one column but the
 * thumbnails had already grown, so the tallest arrangement carried the biggest
 * pictures and measured 446. Tying both to the same threshold means the pictures
 * only grow once there is a second column to put them beside.
 *
 * ⚠️ THE LEFT COLUMN IS PINNED NARROW SO THE RIGHT ONE CAN BREATHE. At 300px it
 * left Blot ~200px and the question wrapped to six lines, which is a paragraph
 * pretending to be a chat message. 268 is the floor the funnel can take (84 thumb
 * + 40 label + 32 value + gaps still leaves an 84px bar) and it buys the reply
 * two lines back.
 *
 * ⚠️ THE FUNNEL IS PER AD, STACKED, NOT A COLUMN PER METRIC. This was a table —
 * three metric columns across, one ad per row — which reads as a spreadsheet and
 * makes the reader compare down the columns. Stacking Views/Clicks/Results
 * beside each thumbnail makes each ad its own small funnel, which is the shape
 * the number actually has: everyone who saw it, then the ones who clicked, then
 * the ones who bought.
 *
 * ⚠️ "RESULTS", NOT "SALES". It is Meta's own word for the objective's
 * conversion, and this band is read by people who live in Ads Manager. Naming it
 * Sales quietly assumes ecommerce, and half of Blot's users run lead campaigns
 * where the result is a form fill.
 *
 * ⚠️ THE NUMBERS ONLY WORK BECAUSE VIEWS ARE FLAT. 12.4k, 11.9k and 12.1k means
 * every ad got the same shot at the same audience — so when clicks and results
 * fan out 100/83/35 and 100/77/18, the creative is the only variable left
 * standing. Make the views uneven and the card proves nothing: a reader can just
 * say the third was under-delivered.
 *
 * ⚠️ IT ENDS IN A QUESTION, AND THAT IS THE PRODUCT. Blot does not act on what
 * it learns; it comes back and asks. The right column is the human-in-the-loop
 * gate that every campaign change goes through, drawn at the exact moment it
 * matters — the conclusion is formed, the next campaign is not built yet, and
 * the reader is the one who decides. A card that ended in "so the new campaign
 * leads with people" was claiming an autonomy the product deliberately does not
 * have.
 *
 * ⚠️ THE GUTTER MARK AND THE BARE PROSE ARE THE SHOWCASE'S CONVENTION, ON
 * PURPOSE. The real chat gives Blot no avatar and no bubble (ChatMessage.jsx);
 * ShowcaseAvatar explains why this page adds one anyway, and the same reasoning
 * applies here. Bubble shape and colour are still the product's.
 *
 * ⚠️ THE TWO REPLIES ARE NOT BUTTONS AND MUST NOT LOOK LIKE THEM. They are drawn
 * flat, with no ring and no hover, because a control a reader presses and which
 * does nothing is worse than no control at all. They are here to show that an
 * answer is expected, not to collect one.
 */
const METRICS = [
  ["Views", "views", "v"],
  ["Clicks", "clicks", "c"],
  ["Results", "results", "r"],
];

const ADS = [
  { src: "ad-3", views: "12.4k", clicks: "486", results: "22", v: 100, c: 100, r: 100 },
  { src: "ad-5", views: "11.9k", clicks: "402", results: "17", v: 96, c: 83, r: 77 },
  { src: "ad-6", views: "12.1k", clicks: "168", results: "4", v: 98, c: 35, r: 18, weak: true },
];

function Funnel({ ad }) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      {METRICS.map(([label, key, pctKey]) => (
        <div key={label} className="flex items-center gap-2">
          <span className="w-[40px] shrink-0 text-[10px] leading-none text-slate">{label}</span>
          <span className="h-1.5 min-w-0 flex-1 rounded-full bg-ink/[0.07]">
            <span
              style={{ width: `${ad[pctKey]}%` }}
              className="block h-full rounded-full bg-plum/50"
            />
          </span>
          <span className="w-[32px] shrink-0 text-right text-[11px] font-medium leading-none text-ink">
            {ad[key]}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function ImprovesVisual() {
  return (
    <VisualCard caption="Your last campaign, ad by ad" className="@container">
      {/* ⚠️ A CONTAINER QUERY, NOT A BREAKPOINT, AND THE 768 BUG IS WHY. This
          split on sm: — a VIEWPORT width — and the card's width does not track
          the viewport, because at md the tab list takes its share back. At 768
          the card is 415px wide, the fixed 258px column left Blot 109px, the
          question wrapped to fourteen lines and the card measured 790px with 6px
          of horizontal overflow. Two columns are a function of how wide THIS BOX
          is, so that is what gets asked.

          ⚠️ THE THRESHOLD IS THE CONTENT BOX, NOT THE CARD. container-type:
          inline-size queries the container's CONTENT width, so the card's own
          p-5 is already subtracted before the number is compared. A 571px card
          answers 531, which is how a first attempt at 540 sat in one column at
          1024 while working at 1280 — a 29px miss that looked like the query
          was ignored. 500 is the arithmetic: 258 left + 24 gap + 24 rule +
          ~200 for the reply, with the padding already gone. */}
      <CardBody className="gap-5 @[500px]:flex-row @[500px]:items-start @[500px]:gap-6">
        <div className="space-y-3.5 @[500px]:w-[258px] @[500px]:shrink-0 @[560px]:w-[268px]">
          {ADS.map((ad) => (
            <div key={ad.src} className="flex items-center gap-3">
              <div
                className={`relative h-[60px] w-[60px] shrink-0 overflow-hidden rounded-md bg-ink/[0.04] @[500px]:h-[72px] @[500px]:w-[72px] @[560px]:h-[84px] @[560px]:w-[84px] ${
                  ad.weak ? "opacity-45" : ""
                }`}
              >
                <Image
                  src={`/landing/agency/${ad.src}.webp`}
                  alt=""
                  fill
                  sizes="84px"
                  className="object-cover"
                />
              </div>
              <Funnel ad={ad} />
            </div>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 gap-2.5 @[500px]:border-l @[500px]:border-ink/[0.06] @[500px]:pl-6">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
            <BlotMark alt="" className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="mb-1 text-[10px] font-medium text-slate">Blot</p>
            <p className="text-[12px] leading-relaxed text-ink/85 md:text-[13px]">
              Same reach on all three, so this is not targeting. The two that sold show the pack
              being worn. Want the next set built around people, and the catalogue frames dropped?
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5" aria-hidden="true">
              {["Do it", "Show me first"].map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] leading-none text-slate"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </CardBody>
    </VisualCard>
  );
}
