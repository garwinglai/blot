export default function ErrorState({ title = "Access Denied", message }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-light">
      <div className="text-center">
        <h1 className="text-2xl font-light text-bg-dark mb-4">{title}</h1>
        <p className="text-neutral-dark">{message}</p>
      </div>
    </div>
  );
}
