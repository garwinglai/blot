import ShimmerBlock from "./ShimmerBlock";

export default function MediaSkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div>
          <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
          <ShimmerBlock className="w-32 aspect-square" />
        </div>
        <div>
          <h3 className="text-sm font-medium text-ink mb-3">Your Images</h3>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <ShimmerBlock key={i} className="aspect-square" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
