/**
 * Placeholder shown while a previously-opened conversation's messages are
 * fetched for the first time this session. Mirrors the chat rhythm — a couple
 * of right-aligned user bubbles and left-aligned assistant blocks — so the
 * layout doesn't jump when the real messages land. Revisits render from the
 * warm SWR cache and never see this.
 *
 * ⚠️ The bars are `slate/15`, measured against chat's `sand` ground, which is
 * near black in dark mode. The pulse halves the contrast at its trough: 10% drops
 * under 3 ΔL* there and reads as invisible, 15% stays at about 4. The same value
 * works in light mode.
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
