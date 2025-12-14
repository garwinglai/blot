import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

export function useCampaigns() {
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

  return {
    campaigns,
    loading,
  };
}
