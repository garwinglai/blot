"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function TermsOfService() {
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
          <div name="termly-embed" data-id="36a274ce-71c1-459d-b917-c29351de0179" />
        </div>
      </div>
    </div>
  );
}
