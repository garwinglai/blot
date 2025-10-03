"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import AvatarDropdown from "./AvatarDropdown";

export default function NavBar() {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeMode, setActiveMode] = useState("generate");
  const pathname = usePathname();

  const toggleDropdown = () => {
    setIsDropdownOpen(!isDropdownOpen);
  };

  const closeDropdown = () => {
    setIsDropdownOpen(false);
  };

  const isDashboard = pathname === "/dashboard";

  return (
    <nav className="bg-white border-b border-gray-200 px-16 shadow-sm">
      <div className="mx-auto flex justify-between items-center">
        {/* Logo/Brand */}
        <div className="flex items-center">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 hover:opacity-80 transition-opacity duration-200"
          >
            <Image
              src="/logo/lumi-logo.png"
              alt="Lumi AI"
              width={500}
              height={500}
              className="h-16 w-auto"
              priority
            />
          </Link>
        </div>

        {/* Dashboard Toggle Mode */}
        {isDashboard && (
          <div className="flex items-center">
            <div className="relative flex bg-gray-100 rounded-lg p-1 overflow-hidden">
              {/* Flowing Background Animation */}
              <div
                className="absolute top-1 bottom-1 bg-white rounded-md shadow-sm transition-all duration-500 ease-out"
                style={{
                  left: "4px",
                  width: "calc(50% - 4px)",
                  transform:
                    activeMode === "generate"
                      ? "translateX(0)"
                      : "translateX(calc(100% + 4px))",
                }}
              />

              <button
                onClick={() => setActiveMode("generate")}
                className={`relative z-10 px-4 py-2 rounded-md text-sm font-medium transition-colors duration-300 ${
                  activeMode === "generate"
                    ? "text-gray-900"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Generate
              </button>
              <button
                onClick={() => setActiveMode("analyze")}
                className={`relative z-10 px-4 py-2 rounded-md text-sm font-medium transition-colors duration-300 ${
                  activeMode === "analyze"
                    ? "text-gray-900"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Analyze
              </button>
            </div>
          </div>
        )}

        {/* Avatar Dropdown */}
        <div className="relative">
          <button
            onClick={toggleDropdown}
            className="flex items-center justify-center w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full text-white font-semibold text-sm hover:from-blue-600 hover:to-purple-700 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            aria-label="User menu"
          >
            U
          </button>

          {isDropdownOpen && <AvatarDropdown onClose={closeDropdown} />}
        </div>
      </div>
    </nav>
  );
}
