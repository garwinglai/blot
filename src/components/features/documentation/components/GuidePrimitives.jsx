// Shared building blocks for every guide. Keeping the vocabulary small (title,
// section, steps, callout) is what keeps the docs consistent and slop-free.
// Guides compose these instead of inventing their own markup.
//
// TYPE + COLOR, deliberately:
//   title 19 / section 15 / body 14  — three clear steps. When the section
//   heading sat at body size, the only thing separating them was weight, and
//   the page read as one block.
//   Body is ink/85, not slate. Slate (#7d8791) on paper is about 3.4:1, under
//   the 4.5:1 readable floor, which is why this felt washed out to read. Ink is
//   the same token the rest of the app uses for content, so nothing goes
//   off-brand: slate stays for genuinely secondary things (captions, the nav).

import { emphasizeKeys } from "./Key";

export function Guide({ title, intro, children }) {
  return (
    // Deep bottom padding is scroll room, not whitespace. Without it the last
    // section can only ever sit at the bottom edge of the panel, so jumping to
    // it from the on-this-page rail barely moves and you read it in a sliver.
    <article className="max-w-xl pb-72">
      <h1 className="text-[19px] font-semibold text-ink tracking-[-0.01em]">{emphasizeKeys(title)}</h1>
      {intro && <p className="text-[14px] text-ink/70 mt-2 leading-relaxed">{emphasizeKeys(intro)}</p>}
      {/* Sections need real air between them. At this size a tight gap makes one
          long guide read as a single wall, and the headings stop working as
          entry points. */}
      <div className="mt-7 space-y-9">{children}</div>
    </article>
  );
}

// A screenshot of the real app with a caption under it. Images live in
// /public/docs and are captured from the running app, so the frame is the app's
// own chrome. Plain <img>: these are fixed local files, not user content, and
// next/image's layout machinery buys nothing inside a scrolling panel.
// `size="sm"` halves the cap. Tall portrait crops (a single ad card) run to a
// huge block at the full width and swamp the guide around them.
// `sources` lays several examples out in a two-column grid under one caption,
// for images that only make sense next to each other (four ads off the same
// product). Two fill one row, four stack 2 by 2, and the grid keeps every cell
// the same width instead of letting a flex row squeeze them as the count grows.
export function Shot({ src, sources, alt, caption, size }) {
  const list = sources || [src];
  const width = sources ? "" : size === "sm" ? "max-w-[210px]" : "max-w-[420px]";
  return (
    // my-6 beats the section's own space-y-4 (margins collapse to the larger),
    // so a screenshot gets real air on both sides instead of sitting tight
    // against the sentence above it and its own caption below.
    <figure className="my-6">
      <div className={sources ? "grid grid-cols-2 gap-3 max-w-[420px]" : ""}>
        {list.map((url) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={url}
            src={url}
            alt={alt}
            loading="lazy"
            // Capped: at body size a full-width screenshot dominates the guide
            // it is supporting. This keeps it an illustration, not the main event.
            className={`w-full rounded-lg border border-slate/20 bg-card ${width}`}
          />
        ))}
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-[12.5px] text-slate leading-relaxed">{caption}</figcaption>
      )}
    </figure>
  );
}

// Short generated clips, played inline. Muted + loop + playsInline so they
// behave like illustrations rather than media that demands attention: no sound,
// no controls to hunt for, no autoplay policy fight on mobile.
//
// Vertical ad clips are tall, so two of them sit side by side under one caption
// instead of stacking into a wall the reader has to scroll past.
export function Clip({ src, sources, caption }) {
  const list = sources || [src];
  return (
    <figure className="my-6">
      <div className="flex gap-3">
        {list.map((url) => (
          <video
            key={url}
            src={url}
            autoPlay
            muted
            loop
            playsInline
            className="w-full max-w-[170px] rounded-lg border border-slate/20 bg-card"
          />
        ))}
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-[12.5px] text-slate leading-relaxed">{caption}</figcaption>
      )}
    </figure>
  );
}

// `id` makes the section addressable: it feeds the on-this-page list and lets
// another guide deep-link straight to it (?panel=docs&tab=ads&section=copy).
// data-title carries the label so the list never has to un-slug an id.
export function GuideSection({ id, title, children }) {
  return (
    <section id={id} data-title={title} className="scroll-mt-2">
      {/* data-title above keeps the raw string for the on-this-page list; only
          the rendered heading gets the key styling. */}
      {title && <h2 className="text-[15px] font-semibold text-ink mb-3">{emphasizeKeys(title)}</h2>}
      <div className="space-y-4 text-[14px] text-ink/85 leading-relaxed">{children}</div>
    </section>
  );
}

export function Steps({ items }) {
  return (
    <ol className="space-y-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="shrink-0 w-[18px] h-[18px] mt-[3px] rounded-full bg-ink/[0.06] text-ink/70 text-[10px] font-semibold flex items-center justify-center">
            {i + 1}
          </span>
          <span className="text-[14px] text-ink/85 leading-relaxed">{item}</span>
        </li>
      ))}
    </ol>
  );
}

// Unordered sibling of Steps, for tips where nothing happens in an order. A
// numbered list implies a sequence, which reads as instructions the user has to
// follow rather than advice they can pick from.
export function Bullets({ label, items }) {
  return (
    <div>
      {label && <p className="text-[14px] font-semibold text-ink mb-1.5">{label}</p>}
      <ul className="space-y-1.5">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="shrink-0 mt-[9px] w-1 h-1 rounded-full bg-ink/30" />
            <span className="text-[14px] text-ink/85 leading-relaxed">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// A single takeaway worth pulling out of the body. Apricot edge, no icon.
export function Callout({ children }) {
  return (
    <div className="border-l-2 border-apricot pl-3.5 py-0.5 text-[14px] text-ink/85 leading-relaxed">
      {children}
    </div>
  );
}
