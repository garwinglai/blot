/**
 * Loading spinner animation
 * @param {string} size - "sm" | "md" | "lg" (default: "md")
 * @param {string} className - Additional classes
 */
export default function LoadingSpinner({ size = "md", className = "" }) {
  const sizes = {
    sm: "w-5 h-5 border",
    md: "w-8 h-8 border-2",
    lg: "w-12 h-12 border-2",
  };

  return (
    <div
      className={`${sizes[size]} border-silver border-t-plum rounded-full animate-spin ${className}`}
    />
  );
}
