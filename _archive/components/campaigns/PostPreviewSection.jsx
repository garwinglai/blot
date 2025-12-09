import PostCard from "./PostCard";

export default function PostPreviewSection({ isGeneratingPost, campaign }) {
  if (
    !isGeneratingPost &&
    (!campaign.graph_state?.awaitingApproval || !campaign.graph_state?.plan?.posts)
  ) {
    return null;
  }

  return (
    <div className="pb-8 border-b border-neutral-dark/10">
      <div className="flex items-center gap-3 mb-4">
        <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest">
          {isGeneratingPost
            ? "Generating Post"
            : `Pending Post${
                campaign.graph_state?.plan?.posts?.length > 1 ? "s" : ""
              }`}
        </div>
        {isGeneratingPost && (
          <div className="flex items-center gap-1">
            <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"></span>
            <span
              className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"
              style={{ animationDelay: "0.2s" }}
            ></span>
            <span
              className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"
              style={{ animationDelay: "0.4s" }}
            ></span>
          </div>
        )}
      </div>

      {/* Show generating skeleton or actual posts */}
      {isGeneratingPost && !campaign.graph_state?.plan?.posts ? (
        <div className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm animate-pulse">
          <div className="flex items-start justify-between mb-3">
            <div className="h-3 w-16 bg-neutral-dark/10 rounded"></div>
            <div className="h-3 w-24 bg-neutral-dark/10 rounded"></div>
          </div>
          <div className="space-y-2">
            <div className="h-3 w-full bg-neutral-dark/10 rounded"></div>
            <div className="h-3 w-5/6 bg-neutral-dark/10 rounded"></div>
            <div className="h-3 w-4/6 bg-neutral-dark/10 rounded"></div>
          </div>
        </div>
      ) : (
        campaign.graph_state?.plan?.posts && (
          <div className="space-y-4">
            {campaign.graph_state.plan.posts.map((post, index) => (
              <PostCard
                key={index}
                post={post}
                index={index}
                requiredInfo={campaign.graph_state?.requiredInfo}
              />
            ))}
          </div>
        )
      )}

      {!isGeneratingPost && campaign.graph_state?.awaitingApproval && (
        <div className="mt-4 flex items-start gap-2">
          <div className="text-xs text-neutral-dark/60">
            <span className="inline-block w-2 h-2 bg-yellow-400 rounded-full mr-2 animate-pulse"></span>
            Awaiting your approval in chat →
          </div>
        </div>
      )}
    </div>
  );
}
