import ShimmerBlock from "./ShimmerBlock";

export default function ColorsSkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <h3 className="text-sm font-medium text-ink mb-3">Your Colours</h3>
      <div className="grid grid-cols-2 gap-6">
        <ShimmerBlock className="h-56" />
        <ShimmerBlock className="h-56" />
      </div>
    </div>
  );
}
