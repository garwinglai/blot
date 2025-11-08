export default function ProfileField({ label, value, mono = false }) {
  return (
    <div>
      <label className="block text-sm font-light text-neutral-dark mb-2">
        {label}
      </label>
      <div
        className={`bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 font-light text-neutral-dark ${
          mono ? "text-xs font-mono" : ""
        }`}
      >
        {value || "N/A"}
      </div>
    </div>
  );
}
