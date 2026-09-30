"use client";

/**
 * SectionHeader - Clean label with friendly subtitle and optional count
 *
 * @param {string} label - Uppercase section label
 * @param {string} subtitle - Friendly description (lowercase)
 * @param {string} count - Optional count like "3/5"
 * @param {ReactNode} action - Optional control that sits beside the label
 */
export default function SectionHeader({ label, subtitle, count, action = null }) {
  return (
    <div className="flex items-baseline justify-between mb-4">
      <div>
        <div className="flex items-center gap-1">
          <h4 className="text-xs uppercase tracking-wider text-slate">
            {label}
          </h4>
          {action}
        </div>
        {subtitle && (
          <p className="text-sm text-slate mt-0.5">{subtitle}</p>
        )}
      </div>
      {count && (
        <span className="text-xs text-slate">{count}</span>
      )}
    </div>
  );
}
