"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";

export default function PublicNav() {
  const pathname = usePathname();

  // Define routes where navbar should be hidden
  const hiddenRoutes = [
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/", // Hide on home page - it has its own nav
    "/auth", // Hide on all auth pages
  ];

  // Check if current path should hide navbar
  const shouldHide = hiddenRoutes.some((route) => pathname === route || pathname.startsWith(route));

  if (shouldHide) {
    return null;
  }
  return (
    <nav className="bg-white border-b border-gray-200 px-4 shadow-sm">
      <div className="max-w-7xl mx-auto flex justify-between items-center">
        {/* Logo/Brand */}
        <div className="flex items-center">
          <Link
            href="/"
            className="flex items-center gap-2 hover:opacity-80 transition-opacity duration-200"
          >
            <Image
              src="/logo/lumi_primary_logo_and_wordmark.png"
              alt="Lumi AI"
              width={500}
              height={500}
              className="h-16 w-auto"
              priority
            />
          </Link>
        </div>

        {/* Sign In / Sign Up Buttons */}
        <div className="flex items-center gap-4">
          <Link
            href="/sign-in"
            className="text-gray-700 hover:text-gray-900 px-3 py-2 rounded-md text-sm font-medium hover:bg-gray-100 transition-colors"
          >
            Sign In
          </Link>
          <Link
            href="/sign-up"
            className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            Sign Up
          </Link>
        </div>
      </div>
    </nav>
  );
}
