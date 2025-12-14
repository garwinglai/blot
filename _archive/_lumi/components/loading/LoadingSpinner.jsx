/**
 * Reusable loading spinner component
 * @param {string} message - Optional message to display below spinner
 * @param {string} className - Optional additional CSS classes
 */
export default function LoadingSpinner({ message = "Loading...", className = "" }) {
  return (
    <div className={`bg-white p-8 rounded-lg shadow-md ${className}`}>
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
        <p className="mt-4 text-gray-600">{message}</p>
      </div>
    </div>
  );
}
