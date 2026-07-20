"use client";

import { useState } from "react";
import { TopNav } from "@/components/features/landing/TopNav";
import { Footer } from "@/components/features/landing/Footer";
import { WaitlistModal } from "@/components/features/landing/WaitlistModal";

export default function BlogLayout({ children }) {
  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

  const openWaitlist = () => setIsWaitlistOpen(true);

  return (
    <>
      <TopNav onOpenSignup={openWaitlist} />

      <div className="pt-14 min-h-screen bg-paper">{children}</div>

      <Footer />

      <WaitlistModal
        isOpen={isWaitlistOpen}
        onClose={() => setIsWaitlistOpen(false)}
      />
    </>
  );
}
