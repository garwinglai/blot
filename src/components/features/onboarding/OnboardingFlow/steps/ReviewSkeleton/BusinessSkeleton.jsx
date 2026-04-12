import { SectionHeader } from "@/components/ui";
import ShimmerBlock from "./ShimmerBlock";

export default function BusinessSkeleton() {
  return (
    <div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <div>
            <SectionHeader label="Business Name" subtitle="What's your brand called?" />
            <ShimmerBlock className="h-10" />
          </div>
          <div>
            <SectionHeader label="Description" subtitle="The elevator pitch" />
            <ShimmerBlock className="h-24" />
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <SectionHeader label="Industry" subtitle="What space are you in?" />
            <ShimmerBlock className="h-10" />
          </div>
          <div>
            <SectionHeader label="Audience" subtitle="Who are you talking to?" />
            <ShimmerBlock className="h-24" />
          </div>
        </div>
      </div>
    </div>
  );
}
