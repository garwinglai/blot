"use client";

// ChoiceModal's right column — the reason to pick the highlighted option.
//
// `detail` is { heading, body, goodFor?, media?, facts? }. Everything is
// optional: an option with nothing to explain renders an empty column rather
// than inventing filler. `facts` is a list of { label, value } for the concrete
// numbers a choice turns on (a product's price and margin), kept apart from
// `body` so prose and figures never get welded into one sentence.
export default function ChoiceDetail({ detail, placeholder }) {
  if (!detail) {
    return (
      <p className="text-[13px] text-slate/60 leading-relaxed">
        {placeholder || "Pick an option to see what it does."}
      </p>
    );
  }

  const { heading, body, goodFor, media, facts } = detail;

  return (
    <div className="space-y-4">
      {media && (
        <img
          src={media}
          alt=""
          className="w-full max-w-[200px] aspect-square rounded-lg object-cover bg-slate/10"
        />
      )}
      {heading && <p className="text-[15px] font-semibold text-ink">{heading}</p>}
      {body && <p className="text-[13px] text-slate leading-relaxed">{body}</p>}
      {facts?.length > 0 && (
        <dl className="space-y-1.5">
          {facts.map((f) => (
            <div key={f.label} className="flex items-baseline gap-2 text-[12px]">
              <dt className="text-slate uppercase tracking-wide">{f.label}</dt>
              <dd className="text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {goodFor?.length > 0 && (
        <div>
          <p className="text-[13px] font-medium text-ink mb-2">Good for:</p>
          <div className="flex flex-wrap gap-1.5">
            {goodFor.map((g) => (
              <span key={g} className="px-2.5 py-1 rounded-md bg-slate/8 text-[12px] text-slate">
                {g}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
