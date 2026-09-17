/**
 * Every ad, grouped by angle: the hook first because it is what stops the scroll, then
 * the copy as it will run, then the headline, offer and which picture it uses.
 *
 * A left rule holds each ad together instead of a card, so four ads read as four
 * paragraphs of a brief rather than four boxes.
 */
function AdBrief({ ad }) {
  return (
    <div className="border-l-2 border-plum/25 pl-3.5">
      <p className="text-[13px] font-semibold leading-snug text-ink">
        <span className="text-slate">{ad.label} · </span>{ad.hook}
      </p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink/85">{ad.primary_text}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] leading-relaxed text-slate">
        {ad.picture?.image_url && (
          <img src={ad.picture.image_url} alt="" className="h-9 w-9 rounded border border-silver/40 object-cover" loading="lazy" />
        )}
        <span>Headline: {ad.headline}</span>
        {ad.offer && <span>· Offer: {ad.offer}</span>}
        {ad.picture?.text && <span>· Image: {ad.picture.text}</span>}
      </p>
    </div>
  );
}

import SectionLabel from "./SectionLabel";

export default function AdBriefs({ title, angles = [] }) {
  if (!angles.length) return null;
  return (
    <section className="my-3">
      <SectionLabel text={title} />
      <div className="mt-2.5 space-y-3.5">
        {angles.map((angle, n) => (
          <div key={`${angle.name}-${n}`} className="space-y-2.5">
            <div className="text-[12px] text-slate">
              Angle {n + 1} · <span className="font-semibold text-ink">{angle.name}</span>
            </div>
            {(angle.ads || []).map((ad) => <AdBrief key={ad.label} ad={ad} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
