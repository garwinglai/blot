"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TopNav } from "@/components/features/landing/TopNav";
import { Footer } from "@/components/features/landing/Footer";
import { LoginModal } from "@/components/features/auth";
import { signupPath } from "@/lib/auth/signupPath";

/**
 * The chrome every free-tool page wears.
 *
 * ⚠️ IT IS THE MARKETING NAV, NOT A BARE PAGE. Someone arrives here from a search
 * result or a forwarded link with no idea what Blot is, and a tool floating on a
 * blank background gives them nowhere to go when it impresses them. The nav is
 * how the tool leads anywhere.
 *
 * ⚠️ THE SAME LOGIN/SIGNUP SPLIT AS THE BLOG, AND FOR THE SAME REASON. Sign-up is
 * a route and log-in is a modal; these pages carry their own copy of the split
 * because useAuthGate reads a `next`/`error` bounce that only the landing page
 * has. Keep it pointing at /start, not /signup, or every CTA here quietly skips
 * onboarding.
 */
export default function ToolShell({ children }) {
  const router = useRouter();
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  return (
    <>
      <TopNav onOpenSignup={() => router.push(signupPath())} onOpenLogin={() => setIsLoginOpen(true)} />

      {/* pt-14 clears the fixed nav. min-h-screen so a short page still paints
          the page color behind the footer rather than showing the browser's. */}
      <main className="pt-14 min-h-screen bg-paper">{children}</main>

      <Footer />

      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
    </>
  );
}
