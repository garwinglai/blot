/**
 * Loading spinner animation
 * @param {string} size - "xs" | "sm" | "md" | "lg" (default: "md")
 * @param {string} colorClass - Ring colours. Override when the default grey-on-plum
 *   would be invisible, e.g. inside a filled button.
 * @param {string} className - Additional classes
 *
 * ⚠️ The colours are a prop, not something to override via className. Tailwind
 * resolves two classes of equal specificity by CSS source order, not by order
 * of appearance in the string, so passing a colour through className would race
 * the default instead of replacing it.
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
