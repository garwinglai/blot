// The bits every panel in the real workspace shares: a title row across the top
// and, when the panel is asking for a decision, an action bar pinned to the
// bottom. Pulled out so each of the four panels is only the part that differs.

export function PanelHeader({ title, meta, children }) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-slate/10 px-3 py-2 md:px-4 md:py-2.5">
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      {children}
      {meta && (
        <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-slate/60">
          {meta}
        </span>
      )}
    </div>
  );
}

// ⚠️ APPROVE IS PLUM, EVERYWHERE, ALWAYS. Approving is the one moment the
// product hands control back to the person, and it has to look identical every
// place it happens. Coal is the page's default dark and would make the single most
// important control on the section wear the same colour as a chat bubble.
//
// Deny sits first and unstyled. Both being buttons is the human-in-the-loop
// promise made visible: nothing here has happened yet.
export function ApprovalFooter({ approveLabel, denyLabel = "Deny" }) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate/10 px-3 py-2 md:px-4 md:py-2.5">
      <span className="rounded-lg px-2.5 py-1 text-[11px] text-slate md:px-3 md:py-1.5 md:text-[12px]">{denyLabel}</span>
      <span className="rounded-lg bg-plum px-2.5 py-1 text-[11px] font-medium text-cream md:px-3 md:py-1.5 md:text-[12px]">
        {approveLabel}
      </span>
    </div>
  );
}

// Filter/segment chips, as ResearchFilters draws them: active is filled ink,
// the rest are quiet, and each carries its own count so you can tell whether
// clicking it is worth anything before you click it.
export function Chip({ label, count, active }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium ${
        active ? "bg-ink text-paper" : "bg-ink/[0.04] text-slate"
      }`}
    >
      {label}
      {count != null && (
        <span className={active ? "text-paper/60" : "text-slate/65"}>{count}</span>
      )}
    </span>
  );
}
