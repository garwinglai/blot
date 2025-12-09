/**
 * HeroBackground - Background for the landing page hero section
 * Gradient radius matches the CapabilitiesDivider bar width (max-w-7xl with px-6)
 * Uses CSS min() for responsive sizing: min(50vw - 24px, 640px)
 * - On mobile: 50% of viewport minus padding
 * - On desktop: caps at 640px (half of max-w-7xl 1280px)
 */
export default function HeroBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none">
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle min(50vw - 24px, 640px) at 50% 100%, var(--color-grape) 0%, var(--color-apricot) 40%, var(--color-paper) 85%)`,
        }}
      />
    </div>
  );
}
