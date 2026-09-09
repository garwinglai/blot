/**
 * Placeholder shown while a previously-opened conversation's messages are
 * fetched for the first time this session. Mirrors the chat rhythm — a couple
 * of right-aligned user bubbles and left-aligned assistant blocks — so the
 * layout doesn't jump when the real messages land. Revisits render from the
 * warm SWR cache and never see this.
 *
 * ⚠️ THE BARS ARE 15% AND THAT NUMBER IS MEASURED AGAINST THE DARK GROUND, NOT
 * PICKED. Chat paints `sand`, which in dark is #0b0a0e — near the floor, with
 * almost nothing left underneath. `slate` at 10% landed 5.6 ΔL* above it, and
 * the pulse halves that at the bottom of every cycle, so the whole skeleton
 * spent half its time under 3 ΔL* — close enough to invisible that a load read
 * as a black column with a composer stuck to the bottom of it, which is what
 * this component exists to stop. 15% is 9.1 ΔL* at the top of the cycle and 4.1
 * at the trough, so it stays legible throughout. Light mode moves the same way
 * (6.1 ΔL* below sand), so one value is right in both themes.
 */
function Line({ w }) {
  return <div className={`h-3 rounded bg-slate/15 ${w}`} />;
}

function UserBubble({ w }) {
  return (
    <div className="py-2 flex justify-end">
      <div className={`h-9 rounded-xl bg-slate/15 ${w}`} />
    </div>
  );
}

function AssistantBlock({ lines }) {
  return (
    <div className="py-3 space-y-2">
      {lines.map((w, i) => (
        <Line key={i} w={w} />
      ))}
    </div>
  );
}

export default function ChatHistorySkeleton() {
  return (
    // motion-safe, matching TutorialLoading: the pulse is what says "still
    // coming", and for anyone who has asked the OS for less motion the raised
    // contrast above carries that on its own.
    <div className="space-y-1 pt-4 pb-12 motion-safe:animate-pulse" aria-hidden="true">
      <AssistantBlock lines={["w-3/4", "w-full", "w-2/3"]} />
      <UserBubble w="w-40" />
      <AssistantBlock lines={["w-full", "w-5/6", "w-1/2"]} />
      <UserBubble w="w-28" />
      <AssistantBlock lines={["w-2/3", "w-3/4"]} />
    </div>
  );
}
