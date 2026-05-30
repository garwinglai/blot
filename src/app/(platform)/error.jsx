"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({ error, reset }) {
  useEffect(() => {
    // Log the error to an error reporting service
    console.error("Platform error:", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-6">
      <h1 className="text-2xl font-semibold text-ink mb-2">
        Something went wrong
      </h1>
      <p className="text-slate text-center max-w-md mb-8">
        We hit an unexpected error. You can try again or head back home.
      </p>

      <div className="flex gap-3">
        <button
          onClick={reset}
          className="px-6 py-2.5 bg-coal text-cream rounded-lg hover:bg-coal/90 transition-colors text-sm font-medium"
        >
          Try again
        </button>
        <Link
          href="/home"
          className="px-6 py-2.5 border border-slate/30 text-ink rounded-lg hover:border-slate/50 transition-colors text-sm font-medium"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
