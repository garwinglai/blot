"use client";

/** Pick one of the owner's products: the ad task and the campaign task both start here. */
export default function TutorialProductPicker({ prompt, products, onPick }) {
  return (
    <div>
      <p className="text-[14px] text-ink">{prompt}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {products.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            className="flex items-center gap-2 rounded-lg border border-slate/25 bg-raised py-1.5 pl-1.5 pr-3 text-[13px] text-ink transition-colors hover:border-plum/50"
          >
            {p.images?.[0]?.url && <img src={p.images[0].url} alt="" className="h-7 w-7 rounded object-cover" />}
            <span className="max-w-[16rem] truncate">{p.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
