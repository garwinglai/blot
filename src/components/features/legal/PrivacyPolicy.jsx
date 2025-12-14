"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function PrivacyPolicy() {
  useEffect(() => {
    if (document.getElementById("termly-jssdk")) return;
    const js = document.createElement("script");
    js.id = "termly-jssdk";
    js.src = "https://app.termly.io/embed-policy.min.js";
    document.body.appendChild(js);
  }, []);

  return (
    <div className="min-h-screen bg-paper">
      <div className="max-w-4xl mx-auto px-6 py-16">
        <Link
          href="/"
          className="text-sm text-slate hover:text-ink transition-colors"
        >
          &larr; Back to home
        </Link>
        <div className="mt-8">
          <div name="termly-embed" data-id="5719967e-123e-4c0b-8714-73b546dae3c5" />
        </div>
      </div>
    </div>
  );
}
