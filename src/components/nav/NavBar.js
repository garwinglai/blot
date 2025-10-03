"use client";

import { useState } from "react";
import Link from "next/link";
import AvatarDropdown from "./AvatarDropdown";

export default function NavBar() {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const toggleDropdown = () => {
    setIsDropdownOpen(!isDropdownOpen);
  };

  const closeDropdown = () => {
    setIsDropdownOpen(false);
  };

  return (
    <nav className="bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
      <div className="max-w-7xl mx-auto flex justify-between items-center">
        {/* Logo/Brand */}
        <div className="flex items-center">
          <Link
            href="/dashboard"
            className="text-xl font-semibold text-gray-900 hover:text-blue-600 transition-colors duration-200"
          >
            Lumi
          </Link>
        </div>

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
