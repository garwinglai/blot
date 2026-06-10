"use client";

import { useState } from "react";
import { TopNav } from "@/components/features/landing/TopNav";
import { Footer } from "@/components/features/landing/Footer";
import { LoginModal } from "@/components/features/auth";

export default function BlogLayout({ children }) {
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [loginDefaultSignUp, setLoginDefaultSignUp] = useState(true);

  const openSignup = () => {
    setLoginDefaultSignUp(true);
    setIsLoginOpen(true);
  };

  return (
    <>
      <TopNav onOpenSignup={openSignup} />

      <div className="pt-14 min-h-screen bg-paper">{children}</div>

      <Footer />

      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        defaultSignUp={loginDefaultSignUp}
      />
    </>
  );
}
