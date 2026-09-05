import { APPLY } from "@/content/apply";

/**
 * The eligibility rules, each with the reason underneath it.
 *
 * ⚠️ THE REASONS ARE THE WHOLE SECTION. A bare list of requirements reads as a
 * bouncer's clipboard, and a reader who does not qualify leaves annoyed rather
 * than understanding. More usefully for us: the reasons are the only place on
 * this page where Blot demonstrates it can think about advertising at all, which
 * for this reader is the thing actually being evaluated. "Service businesses are
 * out because the result would rest on your close rate" is a sentence an agency
 * that knew what it was doing would say.
 *
 * Numbered rather than bulleted. Four requirements is a list someone checks
 * themselves against one at a time, and numbers make that countable.
 */
export default function ApplyRequirements() {
  return (
    <section className="border-t border-silver/25 py-14">
      <h2 className="text-2xl font-bold tracking-tight text-ink">{APPLY.requirements.title}</h2>

      <ol className="mt-8 space-y-7">
        {APPLY.requirements.items.map((item, i) => (
          <li key={item.title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="mt-0.5 w-5 shrink-0 text-[15px] font-semibold tabular-nums text-plum"
            >
              {i + 1}
            </span>
            <div>
              <h3 className="text-[15px] font-semibold leading-snug text-ink">{item.title}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate">{item.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
