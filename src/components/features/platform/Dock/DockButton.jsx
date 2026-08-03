"use client";

const ACCENTS = {
  plum: "hover:text-plum hover:border-plum/40",
  apricot: "hover:text-apricot hover:border-apricot/40",
};

/**
 * Circular button in the fixed bottom-left dock, with a label that appears on
 * hover. Shared by the usage meter and the feedback button so the dock reads as
 * one cluster instead of three near-identical copies of the same markup.
 */
export default function DockButton({ label, accent = "plum", children, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`group relative w-10 h-10 rounded-full bg-paper border border-silver/40
                  shadow-md flex items-center justify-center text-slate ${ACCENTS[accent]}
                  hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200`}
      {...rest}
    >
      {children}
      <span
        className="absolute left-full ml-3 top-1/2 -translate-y-1/2
                   whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium
                   bg-coal text-cream shadow-lg
                   opacity-0 pointer-events-none
                   group-hover:opacity-100
                   transition-opacity duration-150"
      >
        {label}
      </span>
    </button>
  );
}
