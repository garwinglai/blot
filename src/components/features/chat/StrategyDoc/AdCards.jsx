/**
 * Every ad as a card, grouped under its angle: the hook first because it is what stops
 * the scroll, then the copy, then the headline, offer and image, and why it should work.
 */
function Detail({ term, children }) {
  return (
    <div className="flex gap-2">
      <dt className="w-16 shrink-0 text-slate">{term}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function AdCard({ ad }) {
  return (
    <article className="flex flex-col rounded-xl border border-silver/50 bg-card px-3.5 py-3">
      <div className="text-[11px] font-semibold text-slate">{ad.label}</div>
      <p className="mt-1 text-[14px] font-semibold leading-snug text-ink">{ad.hook}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink/85">{ad.primary_text}</p>
      <dl className="mt-2.5 space-y-1 border-t border-silver/40 pt-2 text-[12px] leading-relaxed">
        <Detail term="Headline">{ad.headline}</Detail>
        {ad.offer && <Detail term="Offer">{ad.offer}</Detail>}
        {ad.picture?.text && (
          <Detail term="Image">
            {ad.picture.image_url && (
              <img src={ad.picture.image_url} alt="" className="mb-1 h-12 w-12 rounded-md border border-silver/30 object-cover" loading="lazy" />
            )}
            {ad.picture.text}
          </Detail>
        )}
      </dl>
      {ad.why && (
        <p className="mt-2 text-[12px] leading-relaxed text-slate">
          <span className="font-medium text-ink/80">Why it should work: </span>
          {ad.why}
        </p>
      )}
    </article>
  );
}

export default function AdCards({ note = null, angles = [] }) {
  if (!angles.length) return null;
  return (
    <div className="@container my-3 space-y-4">
      {note && <p className="text-[12px] text-slate">{note}</p>}
      {angles.map((angle, n) => (
        <section key={`${angle.name}-${n}`}>
          <div className="mb-2 flex items-baseline gap-2">
            <span className="text-[11px] font-semibold text-plum">Angle {n + 1}</span>
            <span className="text-[13px] font-semibold text-ink">{angle.name}</span>
          </div>
          <div className="grid gap-2 @xl:grid-cols-2">
            {(angle.ads || []).map((ad) => <AdCard key={ad.label} ad={ad} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
