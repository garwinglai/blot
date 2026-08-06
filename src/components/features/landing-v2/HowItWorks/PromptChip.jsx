import Image from "next/image";

// What the user types to start the step. One treatment for all four steps, so
// the ladder reads left = the ask, right = what Blot hands back. Reference
// images ride under the pill the way the real composer stacks attachments.
export default function PromptChip({ text, images }) {
  return (
    <div className="mt-5">
      {/* rounded-2xl, not rounded-full: step 3's ask wraps to two lines on
          mobile, and a full radius on a two-line block reads as a lozenge. */}
      <div className="inline-flex items-start gap-2 rounded-2xl border border-slate/20 bg-paper px-3.5 py-1.5 shadow-sm">
        <span className="text-slate/50">@</span>
        <span className="text-[13px] text-ink">{text}</span>
      </div>

      {images?.length > 0 && (
        <div className="mt-2.5 flex gap-2">
          {images.map((img) => (
            <div
              key={img.label}
              className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate/15"
            >
              <Image src={img.src} alt={img.label} fill sizes="64px" className="object-cover" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
