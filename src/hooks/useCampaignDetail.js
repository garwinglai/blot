import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

export function useCampaignDetail(campaignId) {
  const router = useRouter();
  const supabase = createClient();

  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isGeneratingPost, setIsGeneratingPost] = useState(false);

  // Menu and modal states
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const menuRef = useRef(null);
  const titleInputRef = useRef(null);

  // Fetch campaign
  useEffect(() => {
    const fetchCampaign = async () => {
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

        // Fetch campaign from Supabase
        const { data: campaignData, error: campaignError } = await supabase
          .from("campaigns")
          .select("*")
          .eq("id", campaignId)
          .eq("user_id", user.id) // Ensure user owns this campaign
          .single();

        if (campaignError) {
          console.error("Error fetching campaign:", campaignError);
          setLoading(false);
          return;
        }

        if (!campaignData) router.push("campaigns/create");
        setCampaign(campaignData);
      } catch (error) {
        console.error("Unexpected error fetching campaign:", error);
        router.push("campaigns/create");
      } finally {
        setLoading(false);
      }
    };

    fetchCampaign();
  }, [campaignId, supabase, router]);

  // Real-time subscription for campaign updates
  useEffect(() => {
    if (!campaignId) return;

    const channel = supabase
      .channel(`campaign-${campaignId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "campaigns",
          filter: `id=eq.${campaignId}`,
        },
        (payload) => {
          console.log("Campaign updated:", payload);
          const updatedCampaign = payload.new;
          setCampaign(updatedCampaign);

          // Check if we're awaiting approval to stop generating animation
          if (updatedCampaign.graph_state?.awaitingApproval) {
            setIsGeneratingPost(false);
          } else if (updatedCampaign.graph_state?.currentStep === "planning") {
            setIsGeneratingPost(true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [campaignId, supabase]);

  // Watch for new messages to detect when AI is generating
  useEffect(() => {
    if (!campaignId) return;

    const messagesChannel = supabase
      .channel(`messages-${campaignId}-campaign`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          const newMessage = payload.new;
          // If user sends a message while not awaiting approval, we're generating
          if (
            newMessage.role === "user" &&
            !campaign?.graph_state?.awaitingApproval
          ) {
            setIsGeneratingPost(true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(messagesChannel);
    };
  }, [campaignId, campaign?.graph_state?.awaitingApproval, supabase]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };

    if (showMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [showMenu]);

  // Focus input when editing starts
  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  const handleRenameClick = () => {
    setEditedTitle(campaign?.title || "");
    setShowMenu(false);
    setIsEditingTitle(true);
  };

  const handleTitleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveTitle();
    } else if (e.key === "Escape") {
      handleCancelEdit();
    }
  };

  const handleSaveTitle = async () => {
    if (!editedTitle.trim() || isRenaming) return;

    setIsRenaming(true);

    try {
      const { error } = await supabase
        .from("campaigns")
        .update({ title: editedTitle.trim() })
        .eq("id", campaignId);

      if (error) {
        console.error("Error renaming campaign:", error);
        alert("Failed to rename campaign. Please try again.");
        setIsRenaming(false);
        return;
      }

      // Update local state
      setCampaign((prev) => ({ ...prev, title: editedTitle.trim() }));
      setIsEditingTitle(false);
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
    } finally {
      setIsRenaming(false);
    }
  };

  const handleCancelEdit = () => {
    setIsEditingTitle(false);
    setEditedTitle("");
  };

  const handleDeleteClick = () => {
    setShowMenu(false);
    setShowDeleteModal(true);
  };

  const handleDeleteConfirm = async () => {
    if (isDeleting) return;

    setIsDeleting(true);

    try {
      // Get current user
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        alert("Authentication error. Please try again.");
        setIsDeleting(false);
        return;
      }

      // Delete campaign (messages will be cascade deleted due to ON DELETE CASCADE)
      const { error } = await supabase
        .from("campaigns")
        .delete()
        .eq("id", campaignId)
        .eq("user_id", user.id); // Include user_id to ensure real-time triggers properly

      if (error) {
        console.error("Error deleting campaign:", error);
        alert("Failed to delete campaign. Please try again.");
        setIsDeleting(false);
        return;
      }

      // Navigate back to campaigns list or home
      router.push("/campaigns/create");
    } catch (error) {
      console.error("Unexpected error:", error);
      alert("An unexpected error occurred. Please try again.");
      setIsDeleting(false);
    }
  };

  return {
    campaign,
    loading,
    isGeneratingPost,
    showMenu,
    setShowMenu,
    showDeleteModal,
    setShowDeleteModal,
    isEditingTitle,
    editedTitle,
    setEditedTitle,
    isRenaming,
    isDeleting,
    menuRef,
    titleInputRef,
    handleRenameClick,
    handleTitleKeyDown,
    handleSaveTitle,
    handleCancelEdit,
    handleDeleteClick,
    handleDeleteConfirm,
  };
}
