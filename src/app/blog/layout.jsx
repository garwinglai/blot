"use client";

import { useState } from "react";
import { TopNav } from "@/components/features/landing/TopNav";
import { Footer } from "@/components/features/landing/Footer";
import { LoginModal } from "@/components/features/auth";

export default function BlogLayout({ children }) {
  const [isSignupOpen, setIsSignupOpen] = useState(false);

  return (
    <>
      <TopNav onOpenSignup={() => setIsSignupOpen(true)} />

      <div className="pt-14 min-h-screen bg-paper">{children}</div>

      <Footer />

      <LoginModal
        isOpen={isSignupOpen}
        onClose={() => setIsSignupOpen(false)}
        defaultSignUp
      />
    </>
  );
}
