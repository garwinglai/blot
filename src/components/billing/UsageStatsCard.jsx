export default function UsageStatsCard({ usage }) {
  const { tokensUsed, tokensLimit, estimatedCharge } = usage;
  const usagePercentage = (tokensUsed / tokensLimit) * 100;
  const isOverLimit = tokensUsed > tokensLimit;
  const excessTokens = Math.max(0, tokensUsed - tokensLimit);

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Usage this month</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        {/* Token Usage */}
        <div className="mb-6">
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="text-sm font-medium text-bg-dark">
              wabi sabis{" "}
              <span className="text-xs font-light text-neutral-dark/60">
                (credit)
              </span>
            </h3>
            <div className="text-right">
              <span className="text-2xl font-light text-bg-dark">
                {tokensUsed.toLocaleString()}
              </span>
              <span className="text-sm text-neutral-dark">
                {" "}
                / {tokensLimit.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-neutral-dark/10 rounded-full h-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isOverLimit ? "bg-brand-red" : "bg-primary"
              }`}
              style={{ width: `${Math.min(usagePercentage, 100)}%` }}
            />
          </div>

          {isOverLimit && (
            <p className="text-xs text-brand-red mt-2">
              {excessTokens.toLocaleString()} tokens over limit
            </p>
          )}
        </div>

        {/* Estimated Charge */}
        <div className="pt-6 border-t border-neutral-dark/10">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-medium text-bg-dark mb-1">
                Estimated charge
              </h3>
              <p className="text-xs text-neutral-dark/60">
                For current billing period
              </p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-light text-bg-dark">
                ${estimatedCharge.toFixed(2)}
              </div>
            </div>
          </div>

          {excessTokens > 0 && (
            <div className="mt-4 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
              <p className="text-xs text-neutral-dark">
                <strong>Additional usage charges:</strong>{" "}
                {excessTokens.toLocaleString()} tokens × $0.04 = $
                {(excessTokens * 0.04).toFixed(2)}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
