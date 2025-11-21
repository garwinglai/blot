"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import Image from "next/image";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";

export default function AvatarDropdown({ onClose, isAdmin = false }) {
  const router = useRouter();
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose();
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);

  const handleBillingClick = () => {
    onClose();
    router.push("/billing");
  };

  const handleProfileClick = () => {
    onClose();
    router.push("/profile");
  };

  const handleConsoleClick = () => {
    onClose();
    router.push("/admin/dashboard");
  };

  const handleLogoutClick = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      onClose();
      router.push("/");
      router.refresh();
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const menuItems = [
    {
      label: "Billing & subscription",
      icon: "/icons/billing_icon.png",
      onClick: handleBillingClick,
    },
    {
      label: "Profile",
      icon: "/icons/profile_icon.png",
      onClick: handleProfileClick,
    },
    // Only show Console menu item if user is admin
    ...(isAdmin
      ? [
          {
            label: "Console",
            icon: null, // Use Heroicon instead
            onClick: handleConsoleClick,
            isIconComponent: true,
          },
        ]
      : []),
    {
      label: "Logout",
      icon: "/icons/logout_icon.png",
      onClick: handleLogoutClick,
      isDestructive: true,
    },
  ];

  return (
    <div
      ref={dropdownRef}
      className="absolute left-0 bottom-full mb-2 w-56 bg-white rounded-lg shadow-lg border border-gray-200 py-2 z-[100]"
    >
      {menuItems.map((item, index) => (
        <button
          key={item.label}
          onClick={item.onClick}
          className={`w-full flex items-center gap-3 px-3 py-1.5 text-base text-left hover:bg-gray-50 transition-colors duration-150 cursor-pointer ${
            item.isDestructive
              ? "text-brand-red hover:text-brand-red hover:bg-red-50"
              : "text-gray-700"
          }`}
        >
          {item.isIconComponent ? (
            <Cog6ToothIcon className="w-5 h-5 flex-shrink-0" />
          ) : (
            <Image
              src={item.icon}
              alt={item.label}
              width={20}
              height={20}
              className="flex-shrink-0"
            />
          )}
          <span className="font-light">{item.label}</span>
        </button>
      ))}
    </div>
  );
}
