import Image from "next/image";

// A framed real-asset slot. Renders the screenshot once `src` is set; until
// then it shows a labeled placeholder so the layout reads while assets are
// still being generated in Blot.
export default function AssetSlot({ src, alt, label, className = "" }) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate/15 bg-paper shadow-xl shadow-ink/5 ${className}`}
    >
      {src ? (
        <Image
          src={src}
          alt={alt || label}
          width={1200}
          height={900}
          className="w-full h-auto"
        />
      ) : (
        <div className="aspect-[4/3] flex items-center justify-center bg-slate/[0.04] p-6">
          <span className="text-center text-[11px] uppercase tracking-[0.18em] text-slate/60 max-w-[16rem] leading-relaxed">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}
