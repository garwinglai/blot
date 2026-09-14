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
 * It is the marketing nav, not a bare page: someone arrives here from a
 * search result or a forwarded link with no idea what Blot is, and the nav
 * is how the tool leads anywhere once it impresses them.
 *
 * Same login/signup split as the blog: sign-up is a route, log-in is a
 * modal. These pages carry their own copy of the split because useAuthGate
 * reads a `next`/`error` bounce that only the landing page has. Keep it
 * pointing at /start, not /signup, or every CTA here quietly skips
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
