"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import AvatarDropdown from "./AvatarDropdown";
import CampaignsList from "./CampaignsList";
import {
  ChevronLeftIcon,
  RectangleStackIcon,
  PlusIcon,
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
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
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
      <div className="h-full flex flex-col items-center justify-center">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-primary/10 rounded-2xl transition-all duration-200 group cursor-pointer"
          title="Expand navigation"
        >
          <RectangleStackIcon className="w-6 h-6 text-neutral-dark group-hover:text-primary" />
        </button>
        <div className="mt-6 text-xs text-neutral-dark transform -rotate-90 whitespace-nowrap">
          Campaigns
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col px-6 py-8">
      {/* Header */}
      <div className="mb-12 flex items-center justify-between">
        <Image
          src="/logo/lumi_primary_logo_and_wordmark.png"
          alt="Lumi"
          width={90}
          height={90}
          priority
        />

        <button
          onClick={onToggleCollapse}
          className="p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300 cursor-pointer"
          title="Collapse navigation"
        >
          <ChevronLeftIcon className="w-3.5 h-3.5 text-neutral-dark/60" />
        </button>
      </div>

      {/* Campaign Section */}
      <div className="mb-8 px-1">
        <Link href="/campaigns/create" className="flex items-center gap-3 group">
          <div
            className="w-7 h-7 bg-bg-dark text-white hover:bg-bg-dark/80 transition-all duration-300 flex items-center justify-center"
            style={{ borderRadius: '48% 52% 50% 50% / 52% 48% 52% 48%' }}
          >
            <PlusIcon className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold text-bg-dark">New Campaign</span>
        </Link>
      </div>

      <div className="mb-3 px-1">
        <h3 className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest">Campaigns</h3>
      </div>
      <div className="flex-1 overflow-y-auto">
        <CampaignsList />
      </div>

      {/* User Avatar - Moved to bottom */}
      <div className="mt-auto pt-6 border-t border-neutral-dark/10">
        <div className="relative mt-6">
          <button
            onClick={toggleDropdown}
            className="w-full flex items-center gap-3 p-2 rounded-full hover:bg-bg-dark/5 transition-all duration-300 cursor-pointer"
          >
            <div className="flex items-center justify-center w-9 h-9 bg-bg-dark rounded-full text-white font-medium text-xs">
              {user?.email?.charAt(0).toUpperCase() || "U"}
            </div>
            <div className="flex-1 text-left">
              <div className="text-sm font-medium text-bg-dark truncate">
                {user?.email?.split("@")[0] || "User"}
              </div>
              <div className="text-[10px] text-neutral-dark/60">{subscriptionMode}</div>
            </div>
          </button>

          {isDropdownOpen && <AvatarDropdown onClose={closeDropdown} />}
        </div>
      </div>
    </div>
  );
}
