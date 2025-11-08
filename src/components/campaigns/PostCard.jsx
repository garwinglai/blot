export default function PostCard({ post, index, requiredInfo }) {
  return (
    <div
      className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm transition-all duration-300 hover:shadow-md"
      style={{
        animation: "fadeIn 0.5s ease-out",
      }}
    >
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-neutral-dark/60">
          Post {index + 1}
        </span>
        <span className="text-xs text-neutral-dark/40">
          {post.scheduledFor === "immediately"
            ? "Ready to post"
            : new Date(post.scheduledFor).toLocaleDateString()}
        </span>
      </div>
      <p className="text-sm text-bg-dark leading-relaxed whitespace-pre-wrap">
        {post.content}
      </p>
      {requiredInfo && (
        <div className="mt-4 pt-4 border-t border-neutral-dark/5">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-neutral-dark/60">Goal: </span>
              <span className="text-bg-dark">
                {requiredInfo.contentGoal?.replace(/_/g, " ")}
              </span>
            </div>
            <div>
              <span className="text-neutral-dark/60">Audience: </span>
              <span className="text-bg-dark">{requiredInfo.targetAudience}</span>
            </div>
            <div>
              <span className="text-neutral-dark/60">Theme: </span>
              <span className="text-bg-dark">
                {requiredInfo.contentThemes?.replace(/_/g, " ")}
              </span>
            </div>
            <div>
              <span className="text-neutral-dark/60">Schedule: </span>
              <span className="text-bg-dark">{requiredInfo.scheduleType}</span>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
