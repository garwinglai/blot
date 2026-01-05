"use client";

/**
 * SectionHeader - Clean label with friendly subtitle and optional count
 *
 * @param {string} label - Uppercase section label
 * @param {string} subtitle - Friendly description (lowercase)
 * @param {string} count - Optional count like "3/5"
 */
export default function SectionHeader({ label, subtitle, count }) {
  return (
    <div className="flex items-baseline justify-between mb-4">
      <div>
        <h4 className="text-xs uppercase tracking-wider text-slate/60">
          {label}
        </h4>
        {subtitle && (
          <p className="text-sm text-slate mt-0.5">{subtitle}</p>
        )}
      </div>
      {count && (
        <span className="text-xs text-slate/40">{count}</span>
      )}
    </div>
  );
}
