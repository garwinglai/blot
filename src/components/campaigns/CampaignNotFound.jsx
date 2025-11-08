import { useRouter } from "next/navigation";

export default function CampaignNotFound() {
  const router = useRouter();

  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-center max-w-md">
        <div className="text-6xl mb-4">🔍</div>
        <h2 className="text-2xl font-bold text-bg-dark mb-2">
          Campaign Not Found
        </h2>
        <p className="text-neutral-dark mb-6">
          This campaign doesn&apos;t exist or you don&apos;t have access to it.
        </p>
        <button
          onClick={() => router.push("/campaigns")}
          className="px-6 py-2.5 bg-primary text-white rounded-2xl hover:bg-primary-light hover:shadow-lg transition-all shadow-md"
        >
          Back to Campaigns
        </button>
      </div>
    </div>
  );
}
