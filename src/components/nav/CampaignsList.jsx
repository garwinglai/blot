"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { SparklesIcon } from "@heroicons/react/24/outline";

export default function CampaignsList() {
  const pathname = usePathname();
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    const fetchCampaigns = async () => {
      setLoading(true);

      try {
        // Get current user
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          console.error("User not authenticated:", authError);
          setLoading(false);
          return;
        }

        // Fetch campaigns from Supabase
        const { data: campaignsData, error: campaignsError } = await supabase
          .from("campaigns")
          .select("*")
          .eq("user_id", user.id)
          .order("updated_at", { ascending: false }); // Most recently updated first

        if (campaignsError) {
          console.error("Error fetching campaigns:", campaignsError);
          setLoading(false);
          return;
        }

        if (campaignsData) {
          setCampaigns(campaignsData);
        }
      } catch (error) {
        console.error("Unexpected error fetching campaigns:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchCampaigns();

    // Set up real-time subscription for campaign changes
    const setupRealtimeSubscription = async () => {
      // Get user ID for filtering
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      const userId = user.id;

      const channel = supabase
        .channel("campaigns-changes")
        .on(
          "postgres_changes",
          {
            event: "*", // Listen to all events (INSERT, UPDATE, DELETE)
            schema: "public",
            table: "campaigns",
            // Note: Not using filter here as it can cause issues with DELETE events
          },
          (payload) => {
            console.log("Campaign change detected:", payload);
            console.log("Event type:", payload.eventType);
            console.log("Payload data:", payload);

            // Handle different event types for optimized real-time updates
            if (payload.eventType === "INSERT") {
              // Check if it's the current user's campaign
              if (payload.new?.user_id === userId) {
                console.log("Adding new campaign:", payload.new);
                setCampaigns((prev) => [payload.new, ...prev]);
              }
            } else if (payload.eventType === "UPDATE") {
              // Check if it's the current user's campaign
              if (payload.new?.user_id === userId) {
                console.log("Updating campaign:", payload.new.id);
                setCampaigns((prev) =>
                  prev
                    .map((campaign) =>
                      campaign.id === payload.new.id ? payload.new : campaign
                    )
                    .sort(
                      (a, b) => new Date(b.updated_at) - new Date(a.updated_at)
                    )
                );
              }
            } else if (payload.eventType === "DELETE") {
              console.log("Deleting campaign:", payload.old);
              // For DELETE, check if the campaign exists in our current list
              // (which means it belongs to the current user)
              const deletedId = payload.old?.id;
              if (deletedId) {
                setCampaigns((prev) => {
                  const campaignExists = prev.some(
                    (campaign) => campaign.id === deletedId
                  );
                  if (campaignExists) {
                    console.log("Removing campaign from list:", deletedId);
                    return prev.filter((campaign) => campaign.id !== deletedId);
                  }
                  console.log("Campaign not in list, ignoring delete");
                  return prev;
                });
              }
            }
          }
        )
        .subscribe();

      return channel;
    };

    const channelPromise = setupRealtimeSubscription();

    // Cleanup subscription on unmount
    return () => {
      channelPromise.then((channel) => {
        if (channel) {
          supabase.removeChannel(channel);
        }
      });
    };
  }, [supabase]);

  // Loading state
  if (loading) {
    return (
      <div className="p-6 mt-18 flex flex-col items-center justify-center">
        <svg
          className="animate-spin h-8 w-8 text-primary mb-2"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          ></circle>
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          ></path>
        </svg>
        <p className="text-xs text-neutral-dark">Loading campaigns...</p>
      </div>
    );
  }

  // Show animated empty state when no campaigns
  if (campaigns.length === 0) {
    return (
      <div className="p-6 mt-18 flex flex-col items-center justify-center text-center animate-[fadeIn_0.6s_ease-in-out]">
        <div className="animate-[bounce_2s_ease-in-out_infinite]">
          <SparklesIcon className="w-12 h-12 text-neutral-light mb-3" />
        </div>
        <p className="text-sm text-neutral-dark animate-[fadeIn_0.8s_ease-in-out]">
          No campaigns yet
        </p>
        <p className="text-xs text-neutral-dark/70 mt-1 animate-[fadeIn_1s_ease-in-out]">
          Create your first campaign to get started
        </p>
        <style jsx>{`
          @keyframes fadeIn {
            from {
              opacity: 0;
              transform: translateY(10px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className="space-y-0.5 px-1">
      {campaigns.map((campaign) => {
        const isActive = pathname === `/campaigns/${campaign.id}`;

        // Format the updated_at timestamp
        const updatedAt = campaign.updated_at
          ? new Date(campaign.updated_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "";

        return (
          <Link
            key={campaign.id}
            href={`/campaigns/${campaign.id}`}
            className={`block px-4 py-1.5 rounded-full cursor-pointer transition-all duration-300 group relative ${
              isActive
                ? "pl-6"
                : "hover:bg-bg-dark/5"
            }`}
          >
            {isActive && (
              <>
                {/* Prominent active indicator */}
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-3 h-7" style={{ backgroundColor: '#C41E3A' }} />
              </>
            )}
            <h3
              className={`text-sm font-medium line-clamp-1 transition-colors ${
                isActive
                  ? "text-bg-dark"
                  : "text-neutral-dark group-hover:text-bg-dark"
              }`}
            >
              {campaign.title}
            </h3>
            {updatedAt && (
              <p className="text-[10px] text-neutral-dark/50 mt-0.5">Updated {updatedAt}</p>
            )}
          </Link>
        );
      })}
    </div>
  );
}
