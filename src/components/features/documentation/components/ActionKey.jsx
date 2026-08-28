import { ArrowRightIcon, ChatBubbleLeftIcon } from "@heroicons/react/24/outline";

// A legend for buttons the reader is looking at in a screenshot. Each row shows
// the control drawn the way it actually appears, then what it does. Naming the
// button in prose ("Next opens the chat") makes the reader hunt for it; showing
// it does not.
//
// Rows sit in one divided card, the same shape the app uses for its own settings
// and checklist lists. Without the frame the three controls float in the page
// and the eye has to work out which description belongs to which button.
//
// `variant` mirrors the report card: primary is the filled action, quiet is the
// plain-text dismiss, ask carries the chat icon.
function Chip({ label, variant }) {
  if (variant === "primary") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-on-plum">
        {label}
        <ArrowRightIcon className="w-3 h-3" />
      </span>
    );
  }
  if (variant === "ask") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate">
        <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
        {label}
      </span>
    );
  }
  return <span className="text-[12px] font-medium text-slate">{label}</span>;
}

export function ActionKey({ items }) {
  return (
    <dl className="rounded-lg border border-slate/15 bg-card divide-y divide-slate/10 overflow-hidden">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-4 px-3.5 py-2.5">
          <dt className="shrink-0 w-[88px]">
            <Chip label={item.label} variant={item.variant} />
          </dt>
          <dd className="text-[13.5px] text-ink/85 leading-relaxed">{item.text}</dd>
        </div>
      ))}
    </dl>
  );
}
