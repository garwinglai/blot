"use client";

export default function ImportStatusBanner({ status }) {
  if (status === "importing") {
    return (
      <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 backdrop-blur-sm shadow-sm border border-slate/10 text-sm text-slate">
        <div className="w-3.5 h-3.5 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
        <span>Analyzing your brand in the background...</span>
      </div>
    );
  }
  if (status === "done") {
    return (
      <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 backdrop-blur-sm shadow-sm border border-emerald-100 text-sm text-emerald-600">
        <svg className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        <span>Brand analysis complete</span>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 backdrop-blur-sm shadow-sm border border-apricot/20 text-sm text-apricot">
        <span>Brand analysis hit an issue</span>
      </div>
    );
  }
  return null;
}
