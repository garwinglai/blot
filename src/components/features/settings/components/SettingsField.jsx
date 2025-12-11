"use client";

export default function SettingsField({ label, children }) {
  return (
    <div className="mb-2">
      <label className="block text-xs text-slate mb-1">{label}</label>
      <div className="bg-silver/30 rounded-md px-4 py-2 text-graphite">{children}</div>
    </div>
  );
}
