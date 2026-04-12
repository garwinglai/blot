import ImportProgressBar from "./ImportProgressBar";
import BusinessSkeleton from "./BusinessSkeleton";
import MediaSkeleton from "./MediaSkeleton";
import ColorsSkeleton from "./ColorsSkeleton";
import TypographySkeleton from "./TypographySkeleton";
import VoiceSkeleton from "./VoiceSkeleton";
import MessagingSkeleton from "./MessagingSkeleton";

export default function ReviewSkeleton({ progress = [] }) {
  return (
    <div className="space-y-8 text-left">
      <ImportProgressBar progress={progress} />
      <BusinessSkeleton />
      <MediaSkeleton />
      <ColorsSkeleton />
      <TypographySkeleton />
      <VoiceSkeleton />
      <MessagingSkeleton />
      <div className="w-full px-4 py-3 bg-plum/30 text-white/50 rounded-lg font-medium text-center">
        Looks good!
      </div>
    </div>
  );
}
