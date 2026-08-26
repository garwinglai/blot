"use client";

const ACCENTS = {
  plum: "hover:text-plum",
  apricot: "hover:text-apricot",
};

/**
 * One row in the bottom-left dock card. The dock is cut into the viewport's
 * left edge like the nav above it, so its buttons are full-width rows rather
 * than free-floating circles — the three read as one rail, not two shapes.
 *
 * These rows carry no visible label (the dock stays short so the nav card above
 * it keeps its height), so the hover chip is the only thing that names them.
 */
export default function DockButton({ label, accent = "plum", children, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`group relative flex w-full items-center justify-center rounded-md py-2
                  text-slate transition-colors duration-200 ${ACCENTS[accent]}`}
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
