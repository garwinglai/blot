import HeroMentionMenu from "./HeroMentionMenu";

// A committed @product / #image reference, styled like the real composer's chip.
function MentionChip({ trigger, label }) {
  return (
    <span className="mx-0.5 rounded bg-slate/25 px-1.5 py-0.5 text-cream">
      {trigger === "product" ? "@" : "#"}
      {label}
    </span>
  );
}

// The typed line: committed tokens, the character being typed, the caret, and
// the mention menu when the current frame has one open.
export default function HeroChatLine({ frame }) {
  return (
    <div className="relative min-h-[52px] text-[15px] leading-relaxed text-cream">
      {frame.tokens.map((token, n) =>
        token.kind === "chip" ? (
          <MentionChip key={n} trigger={token.trigger} label={token.label} />
        ) : (
          <span key={n}>{token.value}</span>
        )
      )}
      {frame.partial}
      <span className="ml-px inline-block w-px animate-pulse">|</span>

      {frame.menu && (
        <HeroMentionMenu
          trigger={frame.menu.trigger}
          options={frame.menu.options}
          highlighted={frame.menu.highlighted}
        />
      )}
    </div>
  );
}
