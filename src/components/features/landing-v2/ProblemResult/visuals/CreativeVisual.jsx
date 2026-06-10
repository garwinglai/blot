import {
  HandThumbUpIcon,
  ChatBubbleOvalLeftIcon,
  PaperAirplaneIcon,
} from "@heroicons/react/24/outline";

// Replica of FeedAdPreview: Meta feed ad built from the brand's product.
// Image area is a brand-gradient placeholder, easy to swap for a real asset.
export default function CreativeVisual() {
  return (
    <div className="w-full max-w-[320px] bg-white border border-slate/15 rounded-xl shadow-xl shadow-ink/5 overflow-hidden text-ink">
      <div className="flex items-center gap-1.5 px-2.5 py-2">
        <div className="w-6 h-6 rounded-full bg-plum/15 flex items-center justify-center text-plum text-[9px] font-semibold">
          B
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold leading-tight">Your Brand</p>
          <p className="text-[9px] text-slate leading-tight">Sponsored</p>
        </div>
        <span className="text-slate text-[14px] leading-none">···</span>
      </div>

      <p className="text-[11px] px-2.5 pb-2 leading-snug">
        Cozy season is here. 40% off our bestseller this week.
      </p>

      <div className="aspect-square bg-gradient-to-br from-apricot/30 via-grape/20 to-plum/20" />

      <div className="flex items-center gap-2 px-2.5 py-2 bg-slate/5 border-t border-slate/10">
        <div className="min-w-0 flex-1">
          <p className="text-[9px] text-slate uppercase tracking-wide truncate">yourbrand.com</p>
          <p className="text-[11px] font-semibold leading-tight truncate">Shop the bestseller</p>
        </div>
        <span className="bg-slate/15 text-ink text-[10px] font-semibold px-2 py-1 rounded-md whitespace-nowrap">
          Shop now
        </span>
      </div>

      <div className="flex items-center gap-4 px-2.5 py-1.5 text-slate">
        <HandThumbUpIcon className="w-4 h-4" />
        <ChatBubbleOvalLeftIcon className="w-4 h-4" />
        <PaperAirplaneIcon className="w-4 h-4 ml-auto" />
      </div>
    </div>
  );
}
