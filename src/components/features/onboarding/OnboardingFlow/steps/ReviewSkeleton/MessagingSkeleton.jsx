import ShimmerBlock from "./ShimmerBlock";

export default function MessagingSkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
        Words to Avoid
      </h4>
      <div className="flex flex-wrap gap-2 mb-2">
        {["w-16", "w-20", "w-14"].map((w, i) => (
          <ShimmerBlock key={i} className={`h-7 ${w} rounded-md`} />
        ))}
      </div>
      <div className="w-1/2">
        <ShimmerBlock className="h-10" />
      </div>
    </div>
  );
}
