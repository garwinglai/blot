"use client";

/**
 * Shared label + helper-text chrome for every feedstock field. Keeps
 * the BrandKit panel consistent without a copy-paste sweep in each
 * field file.
 */
export default function FieldHeader({ title, description }) {
  return (
    <div className="mb-2">
      <h4 className="text-xs uppercase tracking-wider text-slate/60">{title}</h4>
      {description && (
        <p className="text-[12px] text-slate mt-1 leading-snug">{description}</p>
      )}
    </div>
  );
}
