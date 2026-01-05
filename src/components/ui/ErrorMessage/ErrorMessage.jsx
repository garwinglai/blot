/**
 * Consistent error message display component
 * @param {string} message - Error message to display
 * @param {string} className - Additional classes
 */
export default function ErrorMessage({ message, className = "" }) {
  if (!message) return null;
  return <p className={`text-sm text-apricot ${className}`}>{message}</p>;
}
