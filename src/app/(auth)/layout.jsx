import Link from "next/link";
import Image from "next/image";

export default function AuthLayout({ children }) {
  return (
    <div className="bg-gray-50 h-screen">
      {/* Top navigation with Lumi logo */}
      <nav className="bg-white border-b border-gray-200 px-4 shadow-sm">
        <div className="max-w-7xl mx-auto">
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
        </div>
      </nav>

      {/* Main content area */}
      <div className="flex items-center pt-40 justify-center flex-1">
        <div className="w-full max-w-md px-4">{children}</div>
      </div>
    </div>
  );
}
