// Meter glyph — a dial arc with a needle. Heroicons ships no gauge, and the
// chart icons read as "analytics", which is a different thing from "usage".
//
// The geometry is tuned so the INK is centered in the 24x24 box, not just the
// box itself: a dial has a gap at the bottom, so its drawn bounds (y 5.7-18.3)
// sit around a hub pushed below middle. Center the hub and the icon rides low
// inside the round dock button.
export default function GaugeIcon({ className = "w-5 h-5" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5.45 18.29a8 8 0 1 1 13.1 0" />
      <path d="M12 13.7l2.6-3.7" />
    </svg>
  );
}
