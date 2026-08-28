/**
 * Progress dots indicator
 * @param {number} progress - Progress percentage (0-100)
 * @param {number} count - Number of dots (default: 5)
 * @param {string} className - Additional classes
 */
export default function ProgressDots({ progress = 0, count = 5, className = "" }) {
  const filledCount = Math.floor((progress / 100) * count);

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {Array.from({ length: count }).map((_, i) => {
        const isFilled = i < filledCount;
        const isLoading = i === filledCount;

        return (
          <div
            key={i}
            className={`w-5 h-5 rounded-sm ${
              isFilled
                ? "bg-plum"
                : isLoading
                  ? "bg-transparent border-2 border-plum"
                  : "bg-transparent border border-ink/40"
            }`}
          />
        );
      })}
    </div>
  );
}
