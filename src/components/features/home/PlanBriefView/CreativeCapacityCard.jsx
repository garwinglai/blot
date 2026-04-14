"use client";

const CONFIDENCE_LABELS = {
  high: "Strong testing budget",
  moderate: "Decent testing budget",
  tight: "Tight testing budget",
  estimated: "Estimated capacity",
};

export default function CreativeCapacityCard({ data }) {
  const cc = data?.creative_capacity;
  if (!cc) return null;

  const userSignals = data?.user_signals;
  const mentionedAngles = userSignals?.mentioned_angles || [];
  const productGroups = data?.product_groups || [];
  const allImages = productGroups.length > 0
    ? productGroups.flatMap((g) => g.images || [])
    : (data?.image_urls || data?.images || []).map((u) => (typeof u === "string" ? { url: u } : u));

  return (
    <div>
      <h3 className="text-sm font-medium text-ink mb-3">Creative testing</h3>

      {/* Main capacity statement */}
      <p className="text-[14px] text-ink/80 leading-relaxed">
        Your budget supports testing{" "}
        <span className="font-medium text-ink">{cc.suggested_angles} angles</span>{" "}
        with{" "}
        <span className="font-medium text-ink">{cc.variants_per_angle} variant{cc.variants_per_angle > 1 ? "s" : ""} each</span>{" "}
        ({cc.total_creatives} total creatives).
      </p>

      {/* Spend per creative */}
      {cc.spend_per_creative_daily_cents && (
        <p className="text-[13px] text-ink/60 mt-1">
          ${Math.round(cc.spend_per_creative_daily_cents / 100)}/day per creative.{" "}
          First read after {cc.days_to_evaluate} days.
        </p>
      )}

      {/* Confidence */}
      {cc.confidence && (
        <span className={`inline-block mt-2 text-[11px] font-medium px-2 py-0.5 rounded-full ${confidenceStyle(cc.confidence)}`}>
          {CONFIDENCE_LABELS[cc.confidence] || cc.confidence}
        </span>
      )}

      {/* User signal reference */}
      {mentionedAngles.length > 0 && (
        <p className="text-[13px] text-ink/60 mt-3 leading-relaxed">
          You mentioned wanting to test{" "}
          <span className="font-medium text-ink/70">{mentionedAngles.join(", ")}</span>
          {cc.suggested_angles > mentionedAngles.length
            ? ` — we'll include ${mentionedAngles.length === 1 ? "that" : "those"} plus ${cc.suggested_angles - mentionedAngles.length} more angle${cc.suggested_angles - mentionedAngles.length > 1 ? "s" : ""}.`
            : ` — we'll test ${mentionedAngles.length === 1 ? "that" : "all of those"} in the creative phase.`}
        </p>
      )}

      {/* Product images */}
      {allImages.length > 0 && (
        <div className="mt-4">
          <ImageRow images={allImages} productGroups={productGroups} />
        </div>
      )}
    </div>
  );
}

function confidenceStyle(level) {
  if (level === "high") return "bg-emerald-50 text-emerald-700";
  if (level === "moderate") return "bg-sky/10 text-sky";
  if (level === "tight") return "bg-amber-50 text-amber-700";
  return "bg-slate/10 text-slate";
}

function ImageRow({ images, productGroups }) {
  const hasGroups = productGroups.length > 0;

  if (hasGroups) {
    return (
      <div className="space-y-2">
        {productGroups.map((group) => (
          <div key={group.name}>
            <p className="text-[12px] font-medium text-ink/60 mb-1">{group.name}</p>
            <ThumbnailStrip images={group.images || []} />
          </div>
        ))}
      </div>
    );
  }

  return <ThumbnailStrip images={images} />;
}

function ThumbnailStrip({ images }) {
  const visible = images.slice(0, 6);
  const overflow = images.length - 6;

  return (
    <div className="flex gap-1.5 flex-wrap">
      {visible.map((img, i) => (
        <div key={img.url || i} className="w-9 h-9 rounded-lg overflow-hidden border border-slate/12 bg-slate/5">
          <img src={img.url} alt={img.name || `Product ${i + 1}`} className="w-full h-full object-cover" />
        </div>
      ))}
      {overflow > 0 && (
        <div className="w-9 h-9 rounded-lg border border-dashed border-slate/20 flex items-center justify-center text-[10px] text-slate">
          +{overflow}
        </div>
      )}
    </div>
  );
}
