export default function AuthMessage({ type, message }) {
  if (!message) return null;

  const styles = {
    error: "bg-red-50 border-red-200 text-red-700",
    success: "bg-green-50 border-green-200 text-green-700",
  };

  return (
    <div className={`mb-4 p-3 border rounded-xl text-sm ${styles[type]}`}>
      {message}
    </div>
  );
}
