"use client";

import CreativeHierarchy from "./CreativeHierarchy";

export default function CreativeSection({ plan, data }) {
  const pd = data || plan?.plan_data || {};
  const groups = pd.product_groups || [];
  const hasGroups = groups.length > 0;
  const allImages = hasGroups
    ? groups.flatMap((g) => g.images || [])
    : (pd.image_urls || pd.images || []).map((u) => (typeof u === "string" ? { url: u } : u));

  return (
    <div>
      <h4 className="text-sm font-medium text-ink mb-3">Creatives</h4>

      <CreativeHierarchy data={pd} />

      {allImages.length > 0 && (
        <div className="mt-4">
          {hasGroups ? (
            <div className="space-y-3">
              {groups.map((group) => (
                <div key={group.name}>
                  <p className="text-[13px] font-medium text-ink/70 mb-1.5">{group.name}</p>
                  <ThumbnailRow images={group.images || []} />
                </div>
              ))}
            </div>
          ) : (
            <ThumbnailRow images={allImages} />
          )}
          <p className="text-[13px] text-slate mt-2">
            {hasGroups ? `${groups.length} products` : ""}{hasGroups ? " \u00b7 " : ""}{allImages.length} image{allImages.length !== 1 ? "s" : ""} uploaded
          </p>
        </div>
      )}
    </div>
  );
}

function ThumbnailRow({ images }) {
  const visible = images.slice(0, 6);
  const overflow = images.length - 6;

  return (
    <div className="flex gap-2 flex-wrap">
      {visible.map((img, i) => (
        <div key={img.url || i} className="w-10 h-10 rounded-lg overflow-hidden border border-slate/15 bg-slate/5">
          <img src={img.url} alt={img.name || `Product ${i + 1}`} className="w-full h-full object-cover" />
        </div>
      ))}
      {overflow > 0 && (
        <div className="w-10 h-10 rounded-lg border border-dashed border-slate/20 flex items-center justify-center text-xs text-slate">
          +{overflow}
        </div>
      )}
    </div>
  );
}
