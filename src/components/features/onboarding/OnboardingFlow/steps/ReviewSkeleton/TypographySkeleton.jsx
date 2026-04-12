import { Divider } from "@/components/ui";
import ShimmerBlock from "./ShimmerBlock";

export default function TypographySkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <h3 className="text-sm font-medium text-ink mb-3">Your Typography</h3>
      <div className="space-y-4">
        <div>
          <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
            Your fonts (pick up to 3)
          </h4>
          <div className="grid grid-cols-4 gap-x-6 gap-y-2">
            {Array.from({ length: 8 }, (_, i) => (
              <ShimmerBlock key={i} className="h-8" />
            ))}
          </div>
        </div>
        <Divider label="or choose specific font(s)" className="my-0" />
        <div>
          <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-3">
            Selected (0/2)
          </h4>
          <ShimmerBlock className="h-9 w-24 rounded-md" />
        </div>
      </div>
    </div>
  );
}
