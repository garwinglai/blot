import Image from "next/image";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

// Small image thumbnail attached to the user's message: real image once `src`
// is set, labeled placeholder until.
function Thumb({ src, label }) {
  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-cream/20">
      {src ? (
        <Image src={src} alt={label} fill className="object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-cream/10 p-1">
          <span className="text-center text-[9px] uppercase tracking-[0.12em] text-cream/70 leading-tight">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}

// Step 3 chat: static (no typing animation). The user attaches a product photo
// and a competitor ad, asks for variations, Blot replies, the action chip lands
// — all shown at once.
//
// No card chrome, unlike step 1's. This one sits UNDER the step copy in the same
// column, so a border plus padding would indent every line of the reply past the
// title and caption above it. Bare, the chat shares their left edge.
export default function CreateChatCard({ exchange }) {
  const { user, userImages, reply, action, cta } = exchange;

  return (
    <div className="w-full">
      {/* User command with attached references */}
      <div className="flex justify-end">
        <div className="max-w-[90%] rounded-2xl rounded-br-sm bg-coal px-3.5 py-3 text-[13px] text-cream">
          {user}
          {/* Attachments sit under the command on ITS left edge, the way the
              real composer's ChatImageRow does. Right-pushing them left a gap
              of empty bubble beside a full-width line of text. */}
          {userImages?.length > 0 && (
            <div className="mt-2 flex gap-2">
              {userImages.map((img) => (
                <Thumb key={img.label} src={img.src} label={img.label} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Blot reply */}
      <div className="mt-3">
        <div className="flex items-center gap-1.5">
          <Image src="/logo/primary.png" alt="Blot" width={16} height={16} className="h-3.5 w-3.5 object-contain" />
          <span className="text-xs font-semibold text-ink">Blot</span>
        </div>
        <p className="mt-1 text-[13px] leading-snug text-ink/80">{reply}</p>
        <div className="mt-2.5">
          <span className="inline-flex items-center gap-2 rounded-lg border border-slate/20 bg-slate/[0.04] px-2.5 py-1.5 text-[13px]">
            <span className="font-medium text-ink">{action}</span>
            <span className="text-slate/40">·</span>
            <span className="inline-flex items-center gap-1 font-medium text-plum">
              {cta}
              <ArrowRightIcon className="h-3 w-3" />
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
