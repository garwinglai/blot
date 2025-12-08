export default function PageHeader({ title, subtitle }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold text-ink mb-2">{title}</h1>
      {subtitle && <p className="text-slate">{subtitle}</p>}
    </div>
  );
}