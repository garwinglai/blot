import Link from "next/link";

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
              <img
                src="/logo/lumi-logo.png"
                alt="Lumi AI"
                className="h-16 w-auto"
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
