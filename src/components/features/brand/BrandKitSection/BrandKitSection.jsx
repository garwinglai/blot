"use client";

export default function BrandKitSection({
  title,
  description,
  count,
  countLabel,
  countMax,
  children,
}) {
  // Build the count display string
  const getCountDisplay = () => {
    if (count === undefined || count === null) return null;

    // For sections with a max limit (like Voice), show "X/Y"
    if (countMax) {
      return `${count}/${countMax}`;
    }

    // For sections without a limit, just show descriptive count
    // e.g., "3 colors", "2 styles"
    if (count === 0) return null;
    return `${count} ${countLabel || "selected"}`;
  };

  const countDisplay = getCountDisplay();

  return (
    <section className="border border-silver/30 rounded-lg p-6">
      <div className="flex justify-between items-center mb-1">
        <h2 className="text-xs uppercase tracking-wide text-slate font-medium">
          {title}
        </h2>
        {countDisplay && (
          <span className="text-xs text-slate">{countDisplay}</span>
        )}
      </div>
      {description && (
        <p className="text-sm text-slate mb-6">{description}</p>
      )}
      {children}
    </section>
  );
}
