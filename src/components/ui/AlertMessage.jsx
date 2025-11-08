export default function AlertMessage({ type, message }) {
  if (!message) return null;

  const styles = {
    success: "bg-accent/10 border-accent/20 text-accent-dark",
    error: "bg-brand-red/10 border-brand-red/20 text-brand-red-dark",
    info: "bg-primary/10 border-primary/20 text-primary",
  };

  return (
    <div className={`mb-6 p-4 rounded-2xl border ${styles[type] || styles.info}`}>
      <p className="font-light">{message}</p>
    </div>
  );
}
