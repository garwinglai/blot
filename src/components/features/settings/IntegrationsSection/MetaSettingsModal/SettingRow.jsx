"use client";

/** One setting: a small label over its value, and at most one action on the right. */
export default function SettingRow({ label, children, action = null, onAction }) {
  return (
    <li className="flex items-center justify-between gap-4 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] text-slate">{label}</p>
        <div className="text-[13px] text-ink truncate">{children}</div>
      </div>
      {action && (
        <button type="button" onClick={onAction} className="shrink-0 text-[12px] text-plum hover:underline">
          {action}
        </button>
      )}
    </li>
  );
}
