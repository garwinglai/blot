import { APPLY } from "@/content/apply";

/**
 * The objections, answered, under the form.
 *
 * ⚠️ Under the form, not above it. Someone convinced by the offer should not
 * have to scroll past the questions to reach the form, and someone who is not
 * convinced will keep reading anyway.
 *
 * ⚠️ Every answer is open, no accordion: a collapsed answer is a place to hide
 * a term, and this page's credibility rests on stating the catch plainly.
 *
 * ⚠️ These pairs are also the FAQPage JSON-LD emitted by the route. Editing the
 * copy here changes the structured data, which is fine; adding markup or a
 * component into an answer is not, because the JSON-LD carries the raw string.
 */
export default function ApplyFaq() {
  return (
    <section className="border-t border-silver/25 py-14">
      <h2 className="text-2xl font-bold tracking-tight text-ink">{APPLY.faq.title}</h2>

      <dl className="mt-8 space-y-7">
        {APPLY.faq.items.map((item) => (
          <div key={item.q}>
            <dt className="text-[15px] font-semibold leading-snug text-ink">{item.q}</dt>
            <dd className="mt-1.5 text-[15px] leading-relaxed text-slate">{item.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
