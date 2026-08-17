import HeroCardActions from "./HeroCardActions";

// A campaign plan, sized to the same square as an ad in the marquee.
//
// It exists because a strip of six generated images says Blot makes pictures,
// which is the smallest true thing about the product and the one every other AI
// ad tool also claims. The plan and analysis cards between them are what say it
// decides the campaign and then reads the result — the parts an agency charges
// for. See CLAUDE.md: the bar is better strategic decisions, not better images.
//
// Labels are deliberately the plainest words available. "Objective" is the word
// Meta uses and the word the codebase uses, and it is also a word a reader
// skims past; "Goal" is the same fact at a third the reading age. Same for
// "Audience" to "Who".
export default function HeroPlanCard({ title, rows }) {
  return (
    // Not justify-center any more: the actions are pinned to the bottom with
    // mt-auto, so the card reads top-to-bottom as proposal then decision. py-4
    // and gap-2.5 rather than anything looser because this has to survive the
    // 205px card a 320px phone gets, where a taller rhythm clips.
    <div className="flex h-full flex-col gap-2 px-5 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate">
        {title}
      </p>

      {/* A definition list, because that is exactly what it is: three labelled
          facts. The dotted rule carries the eye across the gap without drawing a
          full table, which at 240px would be more chrome than content. */}
      <dl className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline gap-2">
            <dt className="shrink-0 text-[11px] text-slate">{row.label}</dt>
            <span className="min-w-0 flex-1 border-b border-dotted border-ink/20" />
            <dd className="shrink-0 text-right text-[11.5px] font-medium text-ink">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <HeroCardActions />
    </div>
  );
}
