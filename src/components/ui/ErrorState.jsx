export default function ErrorState({ title, message }) {
  return (
    <div className="flex flex-col items-center justify-center py-20">
      <h2 className="text-xl font-semibold text-ink mb-2">{title}</h2>
      <p className="text-slate">{message}</p>
    </div>
  );
}