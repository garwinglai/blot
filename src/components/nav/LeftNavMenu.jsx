"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import AvatarDropdown from "./AvatarDropdown";
import CampaignsList from "./CampaignsList";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { PLAN_NAMES } from "@/constants/plans";

export default function LeftNavMenu() {
  const pathname = usePathname();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [subscriptionMode, setSubscriptionMode] = useState("Free");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let channel;

    const getUser = async () => {
      try {
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        setUser(currentUser);

        if (currentUser) {
          // Fetch subscription plan and admin status from user profile
          const { data: profile, error } = await supabase
            .from("user_profiles")
            .select("subscription_plan, is_admin")
            .eq("user_id", currentUser.id)
            .single();

          if (!error && profile) {
            const planName = profile.subscription_plan || "free";
            const displayName = PLAN_NAMES[planName] || PLAN_NAMES.free;
            setSubscriptionMode(displayName);
            setIsAdmin(profile?.is_admin || false);
          } else {
            setSubscriptionMode(PLAN_NAMES.free);
            setIsAdmin(false);
          }

          // Set up real-time subscription for plan updates
          channel = supabase
            .channel(`user-profile-changes-${currentUser.id}`)
            .on(
              "postgres_changes",
              {
                event: "UPDATE",
                schema: "public",
                table: "user_profiles",
                filter: `user_id=eq.${currentUser.id}`,
              },
              (payload) => {
                if (payload.new.subscription_plan) {
                  const planName = payload.new.subscription_plan || "free";
                  const displayName = PLAN_NAMES[planName] || PLAN_NAMES.free;
                  setSubscriptionMode(displayName);
                }
              }
            )
            .subscribe();
        }
      } catch (error) {
        console.error("Error fetching user:", error);
        setSubscriptionMode(PLAN_NAMES.free);
      }
    };

    getUser();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  const toggleDropdown = () => {
    setIsDropdownOpen(!isDropdownOpen);
  };

  const closeDropdown = () => {
    setIsDropdownOpen(false);
  };

  return (
    <div className="h-full flex flex-col px-2 py-8">
      {/* Header */}
      <div className="mb-10 px-3">
        <Image
          src="/logo/Blot_LogoAndWordmark.png"
          alt="Blot"
          width={110}
          height={110}
          priority
        />
      </div>

      {/* Navigation Links */}
      <div className="mb-12 space-y-1">
        <Link href="/campaigns/create" className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-primary/10 transition-all duration-300 group">
          <Image
            src="/icons/new_campaign_icon.png"
            alt="New campaign"
            width={20}
            height={20}
            className="flex-shrink-0"
          />
          <span className="text-base font-semibold text-primary-light">New campaign</span>
        </Link>
        <Link
          href="/assets"
          className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-300 ${
            pathname?.startsWith('/assets')
              ? 'bg-white/20 text-white'
              : 'text-neutral-light hover:bg-white/10 hover:text-white'
          }`}
        >
          <Image
            src="/icons/assets_icon.png"
            alt="Assets"
            width={20}
            height={20}
            className="flex-shrink-0"
          />
          <span className="text-base font-light">Assets</span>
        </Link>
        <Link
          href="/branding"
          className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-300 ${
            pathname?.startsWith('/branding')
              ? 'bg-white/20 text-white'
              : 'text-neutral-light hover:bg-white/10 hover:text-white'
          }`}
        >
          <Image
            src="/icons/branding_icon.png"
            alt="Branding"
            width={20}
            height={20}
            className="flex-shrink-0"
          />
          <span className="text-base font-light">Branding</span>
        </Link>
        <Link
          href="/integrations"
          className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-300 ${
            pathname?.startsWith('/integrations')
              ? 'bg-white/20 text-white'
              : 'text-neutral-light hover:bg-white/10 hover:text-white'
          }`}
        >
          <Image
            src="/icons/integrations_icon.png"
            alt="Integrations"
            width={20}
            height={20}
            className="flex-shrink-0"
          />
          <span className="text-base font-light">Integrations</span>
        </Link>
      </div>

      <div className="mb-0.5 px-3">
        <h3 className="text-xs font-light text-neutral-light/60">Your campaigns</h3>
      </div>
      <div className="flex-1 overflow-y-auto">
        <CampaignsList />
      </div>

      {/* User Avatar - Moved to bottom */}
      <div className="mt-auto pt-2 border-t border-white/10">
        <div className="relative px-1">
          <button
            onClick={toggleDropdown}
            className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-white/10 transition-all duration-300 cursor-pointer"
          >
            <Image
              src="/icons/user_icon.png"
              alt="User"
              width={36}
              height={36}
              className="flex-shrink-0"
            />
            <div className="flex-1 text-left">
              <div className="text-sm font-medium text-neutral-light truncate">
                {user?.email?.split("@")[0] || "User"}
              </div>
              <div className="text-[10px] text-neutral-light/60">{subscriptionMode}</div>
            </div>
            <ChevronDownIcon className="w-4 h-4 text-neutral-light/60" />
          </button>

          {isDropdownOpen && <AvatarDropdown onClose={closeDropdown} isAdmin={isAdmin} />}
        </div>
      </div>
    </div>
  );
}
