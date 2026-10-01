"use client";

/**
 * Autosave state, beside the panel title. It rests on "Saved", so it lives in a row that is
 * there anyway rather than holding a footer strip of its own.
 */
export default function SaveStatus({ status }) {
  if (!status) return null;
  const failed = status === "error";
  return (
    <span role="status" className={`inline-flex items-center gap-1.5 text-xs ${failed ? "text-apricot-deep" : "text-slate"}`}>
      {status === "saving" && <span className="w-2.5 h-2.5 border border-slate/40 border-t-transparent rounded-full animate-spin shrink-0" />}
      {status === "saving" && "Saving..."}
      {status === "saved" && "Saved"}
      {failed && "Error saving"}
    </span>
  );
}
