"use client";

/**
 * The empty state: two sentences, no heading, no button.
 *
 * ⚠️ IT USED TO REPEAT ITSELF. The section header already says what this is, so a
 * second headline saying the same thing in different words, above two paragraphs and
 * a third line of caveat, made the emptiest screen in the product the wordiest. The
 * create button moved to the header, where it is in the same place whether or not
 * there are schedules, and this is left with one job: say what happens when you make
 * one.
 *
 * ⚠️ IT TELLS THE TRUTH WHEN THERE IS NOTHING TO WATCH. With no campaign at all the sell is
 * not the point — the next step is. Saying "pick a campaign" to someone with none to pick is
 * how a product reads as broken.
 *
 * ⚠️ THE EMPTY BRANCH USED TO SAY "once it's live on Meta", WHICH IS NO LONGER THE RULE. An
 * agent can be set on a campaign that has not launched; it waits and starts itself at go-live.
 * The thing genuinely missing at this point is a campaign.
 */
export default function SchedulerEmpty({ canCreate }) {
  return (
    <div className="py-12 text-center">
      <p className="mx-auto max-w-sm text-sm leading-relaxed text-slate">
        {canCreate ? (
          <>
            Pick a campaign and a morning. Blot reads it, writes up what changed and
            what to do, and never touches Meta without your approval.
          </>
        ) : (
          <>
            Build a campaign and Blot will watch it for you. Its agent starts reporting
            the morning after you launch.
          </>
        )}
      </p>
    </div>
  );
}
