"use client";

import { PageTransition } from "@/components/ui";

export default function CenteredLayout({ children, className = "", maxWidth = "max-w-4xl" }) {
  return (
    <PageTransition>
      <div className={`${maxWidth} mx-auto px-4 sm:px-6 py-8 ${className}`}>
        {children}
      </div>
    </PageTransition>
  );
}
