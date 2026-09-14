// The approve/deny pair on the marquee's plan and analysis cards.
//
// This is the human-in-the-loop gate drawn rather than described. The subhead
// says "you make the decisions" and this is what that looks like: Blot brings a
// finished recommendation, a person signs it off. It is the single most
// load-bearing thing about the product (see CLAUDE.md — approval before launch,
// budget change, or kill is non-negotiable), and the strip now shows it on every
// card that proposes something.
//
// Deny left, approve right. Approve is the primary and primaries sit rightmost,
// and putting the destructive option under the reader's thumb-path first is how
// approval UIs avoid an accidental yes.
//
// Approve is plum, matching every other approval primary on the page (the plan
// brief, the analyst's Scale/Refresh, Push to Meta in Before/After). One colour
// for one meaning: this is the moment a person signs something off.
//
// Spans, not buttons. These are an illustration inside a strip that is panning
// past — a real control you cannot reliably click is worse than a picture of
// one, and aria-hidden keeps the pair out of the tab order and off screen
// readers entirely.
export default function HeroCardActions() {
  return (
    // ⚠️ Hidden on phones. See the note in HeroPlanCard: the marquee cell is a
    // share of the viewport (17svh) but the card's content is not, and this row
    // is what pushed it past the cell on a phone.
    <div className="mt-auto hidden justify-end gap-1.5 md:flex" aria-hidden="true">
      <span className="rounded-full border border-ink/20 px-2.5 py-1 text-[10px] font-medium text-slate">
        Deny
      </span>
      <span className="rounded-full bg-plum px-2.5 py-1 text-[10px] font-medium text-on-plum">
        Approve
      </span>
    </div>
  );
}
