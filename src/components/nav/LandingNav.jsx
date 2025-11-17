import Link from "next/link";
import Image from "next/image";

export default function LandingNav({ showAuthButtons = true }) {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-bg-dark">
      <div className="max-w-6xl mx-auto px-6 py-2 flex items-center justify-between">
        <Link href="/">
          <Image
            src="/logo/lumi_secondary_logo_and_wordmark.png"
            alt="Blot"
            width={100}
            height={100}
            priority
          />
        </Link>
        {showAuthButtons && (
          <div className="flex items-center gap-6">
            <Link
              href="/sign-in"
              className="text-xs font-light text-neutral-light hover:text-white transition-colors duration-300"
            >
              Log in
            </Link>
            <Link
              href="/sign-up"
              className="px-4 py-2 bg-white text-bg-dark rounded-lg text-xs font-medium hover:bg-white/90 transition-all duration-300"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
