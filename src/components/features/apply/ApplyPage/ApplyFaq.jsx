import { APPLY } from "@/content/apply";

/**
 * The objections, answered, under the form.
 *
 * ⚠️ UNDER THE FORM, NOT ABOVE IT, and that is the opposite of where an FAQ
 * usually goes. Someone convinced by the offer should not have to scroll past
 * eight questions to reach the thing they came to do, and someone who is not
 * convinced will keep reading anyway. Objections after the ask read as
 * reassurance; objections before it read as a list of reasons to hesitate.
 *
 * ⚠️ EVERY ANSWER IS OPEN, NO ACCORDION. Eight short answers are shorter than the
 * clicks needed to open eight of them, and a collapsed answer is a place to hide
 * a term. On a page whose whole credibility rests on stating the catch plainly,
 * hiding anything behind a chevron is the wrong instinct.
 *
 * ⚠️ THESE PAIRS ARE ALSO THE FAQPage JSON-LD emitted by the route. Editing the
 * copy here changes the structured data, which is fine and intended; adding
 * markup or a component into an answer is not, because the JSON-LD carries the
 * raw string.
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
