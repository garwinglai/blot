export default function ShimmerBlock({ className = "" }) {
  return (
    <div
      className={`rounded-lg bg-silver/30 animate-pulse relative overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 animate-skeleton-shimmer" />
    </div>
  );
}
