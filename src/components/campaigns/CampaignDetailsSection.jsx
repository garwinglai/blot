export default function CampaignDetailsSection({ campaign, isGeneratingPost }) {
  return (
    <div className="space-y-12">
      {/* Show creation date for new campaigns */}
      {!campaign.startDate && !campaign.endDate && campaign.created_at && (
        <div className="pb-8 border-b border-neutral-dark/10">
          <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest mb-3">
            Created
          </div>
          <p className="text-base text-bg-dark font-light">
            {new Date(campaign.created_at).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        </div>
      )}

      {/* Placeholder for future data */}
      {!isGeneratingPost &&
        (!campaign.graph_state?.awaitingApproval ||
          !campaign.graph_state?.plan?.posts) && (
          <div className="py-12">
            <p className="text-sm text-neutral-dark/60 font-light leading-relaxed">
              Ask Blot to help you build out your campaign details →
            </p>
          </div>
        )}
    </div>
  );
}
