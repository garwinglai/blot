"use client";

export function TableLoading({ message = "Loading..." }) {
  return (
    <div className="bg-slate/5 rounded-xl p-8 text-center">
      <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-2" />
      <p className="text-sm text-slate">{message}</p>
    </div>
  );
}

export function TableError({ message }) {
  return (
    <div className="bg-apricot/10 rounded-xl p-4 text-center">
      <p className="text-sm text-apricot-deep">{message}</p>
    </div>
  );
}

export function TableEmpty({ message }) {
  return (
    <div className="bg-slate/5 rounded-xl p-8 text-center">
      <p className="text-sm text-slate">{message}</p>
    </div>
  );
}
