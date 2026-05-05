import ShimmerBlock from "./ShimmerBlock";

export default function MediaSkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <h3 className="text-sm font-medium text-ink mb-3">Your Logo</h3>
      <ShimmerBlock className="w-32 aspect-square" />
    </div>
  );
}
