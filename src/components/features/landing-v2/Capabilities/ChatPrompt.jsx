// Chat-input pill echoing the hero's "Ask Blot to …" surface.
export default function ChatPrompt({ children }) {
  return (
    <div className="flex items-center border border-slate/20 rounded-full px-4 py-2.5 text-sm leading-snug group-hover:border-ink/30 transition-colors">
      <span className="text-silver">Ask Blot to&nbsp;</span>
      <span className="text-ink/70">{children}</span>
    </div>
  );
}
