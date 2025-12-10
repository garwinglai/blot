"use client";

import { PageTransition } from "@/components/ui";

export default function CenteredLayout({ children, className = "" }) {
  return (
    <PageTransition>
      <div className={`max-w-4xl mx-auto px-4 sm:px-6 py-8 ${className}`}>
        {children}
      </div>
    </PageTransition>
  );
}
