/**
 * How the campaign is run after launch: each stretch of time against what gets checked
 * and what would make Blot act. A two-column run, so the stretches line up down one edge.
 */
import SectionLabel from "./SectionLabel";

export default function WhenList({ title, stretches = [] }) {
  if (!stretches.length) return null;
  return (
    <section className="my-3">
      <SectionLabel text={title} />
      <div className="@container mt-2">
        <dl className="grid gap-y-2.5">
          {stretches.map((stretch, i) => (
            <div key={`${stretch.title}-${i}`} className="gap-x-5 @sm:grid @sm:grid-cols-[9rem_1fr]">
              <dt className="text-[13px] font-semibold text-ink">{stretch.title}</dt>
              <dd className="m-0 space-y-1">
                {(stretch.lines || []).map((line, j) => (
                  <p key={j} className={`text-[13px] leading-relaxed ${j ? "text-slate" : "text-ink/85"}`}>{line}</p>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
