"use client";

export default function DetailRow({ label, children, wrap }) {
  return (
    <div className={`flex gap-2 min-w-0 ${wrap ? "items-start" : "items-center"}`}>
      <span className="text-ink/80 font-medium text-[11px] flex-shrink-0 w-12">{label}</span>
      <span className={`text-ink text-xs flex-1 min-w-0 ${wrap ? "whitespace-pre-wrap break-words" : "truncate"}`}>
        {children}
      </span>
    </div>
  );
}
