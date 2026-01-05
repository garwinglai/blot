"use client";

/**
 * Dashed button for adding items (colors, fonts, value props, etc.)
 * @param {function} onClick - Click handler
 * @param {boolean} disabled - Whether button is disabled
 * @param {string} className - Additional classes
 * @param {ReactNode} children - Button text (e.g., "+ Add color")
 */
export default function AddButton({ onClick, disabled, className = "", children }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        px-4 py-2 rounded-md text-sm font-medium transition-all duration-200
        border-2 border-dashed border-silver/50 text-slate
        hover:border-slate/50 hover:text-ink
        disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-silver/50 disabled:hover:text-slate
        ${className}
      `}
    >
      {children}
    </button>
  );
}
