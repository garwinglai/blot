"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import AvatarDropdown from "./AvatarDropdown";
import FoldersList from "./FoldersList";
import {
  ChevronLeftIcon,
  FolderIcon,
  PlusCircleIcon,
  HomeIcon,
  PaintBrushIcon,
} from "@heroicons/react/24/outline";

export default function LeftNavMenu({ onToggleCollapse, isCollapsed }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [subscriptionMode, setSubscriptionMode] = useState("Free");

  useEffect(() => {
    const getUser = async () => {
      try {
        const supabase = createClient();
        const { data: { user: currentUser } } = await supabase.auth.getUser();
        setUser(currentUser);
        // TODO: Fetch actual subscription mode from your backend
        setSubscriptionMode("Pro"); // Placeholder
      } catch (error) {
        console.error("Error fetching user:", error);
      }
    };

    getUser();
  }, []);

  const toggleDropdown = () => {
    setIsDropdownOpen(!isDropdownOpen);
  };

  const closeDropdown = () => {
    setIsDropdownOpen(false);
  };

  if (isCollapsed) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-gray-100 rounded-lg transition-colors duration-200 group"
          title="Expand navigation"
        >
          <FolderIcon className="w-6 h-6 text-gray-500 group-hover:text-blue-600" />
        </button>
        <div className="mt-2 text-xs text-gray-400 transform -rotate-90 whitespace-nowrap">
          Campaign
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="p-2 border-b border-gray-200 flex items-center justify-between">
        <Image
          src="/logo/lumi-logo.png"
          alt="Lumi"
          width={80}
          height={80}
          // className="h-8 w-auto"
          priority
        />

        <button
          onClick={onToggleCollapse}
          className="p-1 hover:bg-gray-100 rounded-md transition-colors duration-200 cursor-pointer"
          title="Collapse navigation"
        >
          <ChevronLeftIcon className="w-4 h-4 text-gray-500" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="px-4 py-3 border-b border-gray-200">
        <div className="space-y-2">
          <Link
            href="/dashboard"
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer ${
              pathname === "/dashboard"
                ? "bg-blue-100 text-blue-700 border border-blue-200"
                : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
            }`}
          >
            <HomeIcon className="w-4 h-4" />
            Dashboard
          </Link>
          <Link
            href="/branding"
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer ${
              pathname === "/branding"
                ? "bg-blue-100 text-blue-700 border border-blue-200"
                : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
            }`}
          >
            <PaintBrushIcon className="w-4 h-4" />
            Branding
          </Link>
          <Link
            href="/chat"
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer ${
              pathname === "/chat"
                ? "bg-blue-100 text-blue-700 border border-blue-200"
                : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            New Chat
          </Link>
        </div>
      </div>

      {/* Campaign Section */}
      <div className="px-4 py-3 border-b border-gray-200">
        <h3 className="text-sm font-semibold text-gray-900">Campaign</h3>
      </div>

      {/* Folders List */}
      <FoldersList />

      {/* User Avatar - Moved to bottom */}
      <div className="px-4 py-3 border-t border-gray-200">
        <div className="relative">
          <button
            onClick={toggleDropdown}
            className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors duration-200 cursor-pointer"
          >
            <div className="flex items-center justify-center w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full text-white font-semibold text-sm">
              {user?.email?.charAt(0).toUpperCase() || "U"}
            </div>
            <div className="flex-1 text-left">
              <div className="text-sm font-medium text-gray-900 truncate">
                {user?.email?.split("@")[0] || "User"}
              </div>
              <div className="text-xs text-gray-500">
                {subscriptionMode}
              </div>
            </div>
          </button>

          {isDropdownOpen && <AvatarDropdown onClose={closeDropdown} />}
        </div>
      </div>
    </div>
  );
}
