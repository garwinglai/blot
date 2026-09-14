/**
 * A landing page, drawn rather than photographed.
 *
 * Abstract on purpose: a real screenshot of a real brand's page would claim a
 * review that never happened on a page whose owner never asked. A wireframe
 * shows the shape of what comes back without claiming whose page it was.
 */
export default function PageWireframe() {
  return (
    <div className="flex h-full w-[62px] shrink-0 flex-col gap-[3px] overflow-hidden rounded-[3px] border border-silver/30 bg-raised p-[5px]">
      {/* nav */}
      <div className="flex items-center gap-[3px]">
        <div className="h-[3px] w-[10px] rounded-full bg-plum/60" />
        <div className="ml-auto h-[3px] w-[6px] rounded-full bg-silver/40" />
        <div className="h-[3px] w-[6px] rounded-full bg-silver/40" />
      </div>

      {/* hero band */}
      <div className="h-[16px] w-full rounded-[2px] bg-silver/25" />

      {/* headline + body */}
      <div className="h-[3px] w-[80%] rounded-full bg-silver/50" />
      <div className="h-[2px] w-full rounded-full bg-silver/30" />
      <div className="h-[2px] w-[70%] rounded-full bg-silver/30" />

      {/* the button, the only coloured thing */}
      <div className="mt-[1px] h-[5px] w-[22px] rounded-full bg-plum/70" />

      {/* two cards below the fold */}
      <div className="mt-auto flex gap-[3px]">
        <div className="h-[10px] flex-1 rounded-[2px] bg-silver/20" />
        <div className="h-[10px] flex-1 rounded-[2px] bg-silver/20" />
      </div>
    </div>
  );
}
