import Link from "next/link";
import Image from "next/image";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-paper flex flex-col items-center justify-center px-6">
      {/* Blottie with spinning compass */}
      <div className="relative w-64 h-60 mb-8">
        <Image
          src="/blottie/lost.svg"
          alt="Blottie looking lost"
          fill
          className="object-contain"
          priority
        />
      </div>

      {/* Message */}
      <h1 className="text-2xl font-semibold text-ink mb-2">
        Looks like we&apos;re lost
      </h1>
      <p className="text-slate text-center max-w-md mb-8">
        This page doesn&apos;t exist, but don&apos;t worry — Blottie&apos;s compass will point you home.
      </p>

      {/* Home link */}
      <Link
        href="/home"
        className="px-6 py-2.5 bg-coal text-cream rounded-lg hover:bg-coal/90 transition-colors text-sm font-medium"
      >
        Back to Home
      </Link>
    </div>
  );
}
