"use client";

import Image from "next/image";
import Link from "next/link";

export default function Footer({ onSignIn }) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="py-8 px-6 bg-paper border-t border-silver/30">
      <div className="max-w-7xl mx-auto flex flex-col items-center gap-3">
        <Image src="/logo/primary.png" alt="Blot" width={40} height={40} className="opacity-80" />

        <p className="text-sm text-slate">Developed by Blot Studios.</p>

        <div className="flex items-center gap-4 mt-1">
          <Link
            href="/privacy"
            className="text-xs text-slate/60 hover:text-slate transition-colors"
          >
            Privacy Policy
          </Link>
          <span className="text-slate/30">|</span>
          <Link
            href="/terms"
            className="text-xs text-slate/60 hover:text-slate transition-colors"
          >
            Terms of Service
          </Link>
          {onSignIn && (
            <>
              <span className="text-slate/30">|</span>
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs text-slate/60 hover:text-slate transition-colors"
              >
                Sign in
              </button>
            </>
          )}
        </div>

        <p className="text-xs text-slate/60">© {currentYear} Blot Studios</p>
      </div>
    </footer>
  );
}
