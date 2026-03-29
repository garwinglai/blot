/**
 * Composite health status from all 6 signals.
 * critical: break_even=below AND (trajectory=declining OR funnel=bottleneck)
 * warning: break_even=below OR 2+ bad signals
 * watch: 1 bad signal
 * healthy: no bad signals
 */

const BAD_STATUSES = new Set(["below", "declining", "bottleneck", "wasteful"]);

export function computeCompositeHealth(signals) {
  const { breakEven, benchmark, trajectory, funnel, segment, creative } = signals;

  // Count bad signals (excluding insufficient_data)
  const all = [breakEven, benchmark, trajectory, funnel, segment, creative];
  const badCount = all.filter((s) => s && BAD_STATUSES.has(s.status)).length;
  const dataCount = all.filter((s) => s && s.status !== "insufficient_data").length;

  // If no signals have data, we can't score
  if (dataCount === 0) return "unknown";

  const breakEvenBad = breakEven?.status === "below";
  const trajectoryBad = trajectory?.status === "declining";
  const funnelBad = funnel?.status === "bottleneck";

  // Critical: break-even failed AND either declining or bottleneck
  if (breakEvenBad && (trajectoryBad || funnelBad)) return "critical";

  // Warning: break-even failed OR 2+ bad signals
  if (breakEvenBad || badCount >= 2) return "warning";

  // Watch: 1 bad signal
  if (badCount === 1) return "watch";

  return "healthy";
}
