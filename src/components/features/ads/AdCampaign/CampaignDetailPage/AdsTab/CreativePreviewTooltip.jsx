"use client";

export default function CreativePreviewTooltip({ imageUrl, headline, body, cta, style }) {
  return (
    <div style={style}>
      <div className="bg-white border border-slate/15 rounded-xl shadow-xl w-72 overflow-hidden">
        {imageUrl && (
          <div className="w-full aspect-square bg-slate/5">
            <img src={imageUrl} alt="Ad creative preview" className="w-full h-full object-cover" />
          </div>
        )}
        {(headline || body || cta) && (
          <div className="p-4">
            {headline && <p className="font-medium text-ink text-sm mb-2 line-clamp-2">{headline}</p>}
            {body && <p className="text-slate text-xs leading-relaxed line-clamp-4">{body}</p>}
            {cta && (
              <span className="inline-block mt-3 px-3 py-1.5 bg-plum/10 text-plum text-xs font-medium rounded-full">
                {cta}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
