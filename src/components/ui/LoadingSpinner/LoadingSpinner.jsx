/**
 * Loading spinner animation
 * @param {string} size - "xs" | "sm" | "md" | "lg" (default: "md")
 * @param {string} colorClass - Ring colours. Override when the default grey-on-plum
 *   would be invisible, e.g. inside a filled button.
 * @param {string} className - Additional classes
 *
 * ⚠️ THE COLOURS ARE A PROP, NOT SOMETHING TO OVERRIDE VIA className. Tailwind
 * resolves two classes of equal specificity by CSS source order, not by the order
 * they appear in the string — so passing `border-paper` through className works or
 * does not depending on how the stylesheet happened to be generated. An explicit
 * prop replaces them instead of racing them.
 */
export default function LoadingSpinner({
  size = "md",
  colorClass = "border-silver border-t-plum",
  className = "",
}) {
  const sizes = {
    // Sized to sit beside text in a button without pushing the line height.
    xs: "w-3.5 h-3.5 border",
    sm: "w-5 h-5 border",
    md: "w-8 h-8 border-2",
    lg: "w-12 h-12 border-2",
  };

  return (
    <div
      className={`${sizes[size]} ${colorClass} rounded-full animate-spin ${className}`}
    />
  );
}
