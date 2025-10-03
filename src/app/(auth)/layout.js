import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="bg-gray-50 h-screen">
      {/* Top navigation with Lumi logo */}
      <nav className="bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center">
            <Link
              href="/"
              className="text-xl font-semibold text-gray-900 hover:text-blue-600 transition-colors duration-200"
            >
              Lumi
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
