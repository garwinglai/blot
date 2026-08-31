"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TopNav } from "@/components/features/landing/TopNav";
import { Footer } from "@/components/features/landing/Footer";
import { LoginModal } from "@/components/features/auth";
import { signupPath } from "@/lib/auth/signupPath";

export default function BlogLayout({ children }) {
  const router = useRouter();
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  return (
    <>
      {/* Sign-up is a route, log-in is a modal. The blog gets both for the same
          reasons the landing page does — see useAuthGate, which is where the
          landing page's copy of this split lives. The blog can't use that hook:
          it has no `next`/`error` bounce to read and no search params to wait on. */}
      <TopNav
        // ⚠️ /start, NOT /signup — the blog carries its own copy of the split
        // (it has no `next`/`error` bounce for useAuthGate to wait on), so it has
        // to be changed alongside the hook or every blog CTA quietly skips
        // onboarding. See useAuthGate.openSignup.
        onOpenSignup={() => router.push(signupPath())}
        onOpenLogin={() => setIsLoginOpen(true)}
      />

      <div className="pt-14 min-h-screen bg-paper">{children}</div>

      <Footer />

      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
    </>
  );
}
