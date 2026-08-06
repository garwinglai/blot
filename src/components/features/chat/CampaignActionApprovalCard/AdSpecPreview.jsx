"use client";

/**
 * The full ad, as it will exist on Meta, shown before the owner pushes it.
 *
 * A creative refresh happens mid-flight, where there is no plan page to review — chat
 * IS the review surface. The card used to show a 56px thumbnail, the headline, and two
 * clipped lines of body, which meant approving a live Meta write while seeing maybe a
 * third of what was being written. Everything that lands on the ad is here: the image,
 * the complete copy, where the click goes, the button, and which ad set it joins.
 *
 * Read-only on purpose. Changes happen by talking to Blot, which re-proposes — so
 * there is exactly one path to what ships, and it runs through the conversation.
 */

// Meta CTA enum → the words that actually appear on the button.
const CTA_LABEL = {
  LEARN_MORE: "Learn more",
  SHOP_NOW: "Shop now",
  SIGN_UP: "Sign up",
  GET_OFFER: "Get offer",
  BOOK_TRAVEL: "Book now",
  CONTACT_US: "Contact us",
  DOWNLOAD: "Download",
  SUBSCRIBE: "Subscribe",
  APPLY_NOW: "Apply now",
  GET_QUOTE: "Get quote",
  ORDER_NOW: "Order now",
  SEE_MENU: "See menu",
  WHATSAPP_MESSAGE: "Send WhatsApp message",
  NO_BUTTON: "No button",
};

const FORMAT_LABEL = { carousel: "Carousel", video: "Video", image: "Single image" };

// A URL is a fact the owner needs to check, so show enough of it to check —
// the host and the path, without a 200-character tracking tail.
function shortUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname;
    const full = `${u.host}${path}`;
    return full.length > 52 ? `${full.slice(0, 52)}...` : full;
  } catch {
    return url;
  }
}

function Row({ label, children, title }) {
  if (!children) return null;
  return (
    <div className="flex gap-2 py-1 border-t border-slate/8 first:border-t-0">
      <span className="text-[10px] uppercase tracking-wide text-slate/50 w-[72px] shrink-0 pt-0.5">{label}</span>
      <span className="text-[12px] text-ink/85 leading-snug min-w-0 break-words" title={title}>{children}</span>
    </div>
  );
}

function Media({ payload }) {
  const { media_type, cards, image_url, video_url } = payload;
  if (media_type === "carousel" && Array.isArray(cards)) {
    return (
      <div className="flex items-start gap-2 overflow-x-auto pb-1 mb-2.5">
        {cards.map((card, i) => (
          <div key={i} className="shrink-0 w-[104px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={card.image_url} alt={card.headline || `Card ${i + 1}`} className="w-[104px] h-[104px] rounded-md object-cover border border-slate/10" />
            {card.headline && <p className="text-[10px] text-ink/75 mt-1 leading-tight line-clamp-2">{card.headline}</p>}
          </div>
        ))}
      </div>
    );
  }
  if (media_type === "video" && video_url) {
    return <video src={video_url} controls playsInline preload="metadata" className="w-full max-w-[240px] rounded-md border border-slate/10 bg-black mb-2.5" />;
  }
  if (image_url) {
    /* eslint-disable-next-line @next/next/no-img-element */
    return <img src={image_url} alt={payload.headline || "New creative"} className="w-full max-w-[240px] rounded-md object-cover border border-slate/10 mb-2.5" />;
  }
  return null;
}

export default function AdSpecPreview({ payload }) {
  const { media_type = "image", cards, message, headline, description, cta_type, link, entity_name, angle, hook } = payload;
  const format = FORMAT_LABEL[media_type] || "Single image";
  const cardCount = media_type === "carousel" && Array.isArray(cards) ? ` (${cards.length} cards)` : "";

  return (
    <div className="mb-3">
      <Media payload={payload} />
      <div className="rounded-md bg-slate/4 px-2.5 py-1.5">
        <Row label="Format">{`${format}${cardCount}`}</Row>
        <Row label="Primary">{message}</Row>
        <Row label="Headline">{headline}</Row>
        <Row label="Detail">{description}</Row>
        <Row label="Button">{cta_type ? CTA_LABEL[cta_type] || cta_type : null}</Row>
        <Row label="Goes to" title={link}>{link ? shortUrl(link) : null}</Row>
        <Row label="Ad set">{entity_name}</Row>
        {/* The strategy, recorded with the ad so a later read knows what this tested. */}
        <Row label="Testing">{angle ? (hook ? `${angle}: "${hook}"` : angle) : hook ? `"${hook}"` : null}</Row>
      </div>
    </div>
  );
}
