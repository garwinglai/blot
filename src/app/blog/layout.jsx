"use client";

import { useState } from "react";
import { TopNav } from "@/components/features/landing/TopNav";
import { WaitlistModal } from "@/components/features/landing/WaitlistModal";
import { Footer } from "@/components/features/landing/Footer";
import { LoginModal } from "@/components/features/auth";

export default function BlogLayout({ children }) {
  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  return (
    <>
      <TopNav onOpenWaitlist={() => setIsWaitlistOpen(true)} />

      <div className="pt-14 min-h-screen bg-paper">{children}</div>

      <Footer onOpenLogin={() => setIsLoginOpen(true)} />

      <WaitlistModal
        isOpen={isWaitlistOpen}
        onClose={() => setIsWaitlistOpen(false)}
      />
      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
    </>
  );
}
