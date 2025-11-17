"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import ConfirmationModal from "@/components/ui/ConfirmationModal";
import {
  PencilIcon,
  TrashIcon,
  EllipsisVerticalIcon,
} from "@heroicons/react/24/outline";

export default function CampaignDetailPage() {
  const params = useParams();
  const router = useRouter();
  const supabase = createClient();

  const campaignId = params.campaignId;
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isGeneratingPost, setIsGeneratingPost] = useState(false);
  const [scheduledPosts, setScheduledPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);

  // Menu and modal states
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const menuRef = useRef(null);
  const titleInputRef = useRef(null);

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
  }, [campaignId, supabase]);

  // Fetch scheduled posts
  useEffect(() => {
    const fetchScheduledPosts = async () => {
      if (!campaignId) return;
      
      setLoadingPosts(true);
      
      try {
        const { data: postsData, error: postsError } = await supabase
          .from("scheduled_posts")
          .select("*")
          .eq("campaign_id", campaignId)
          .order("scheduled_for", { ascending: true });

        if (postsError) {
          console.error("Error fetching scheduled posts:", postsError);
        } else {
          setScheduledPosts(postsData || []);
        }
      } catch (error) {
        console.error("Unexpected error fetching scheduled posts:", error);
      } finally {
        setLoadingPosts(false);
      }
    };

    fetchScheduledPosts();
  }, [campaignId, supabase]);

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
          } else if (updatedCampaign.graph_state?.currentStep === "execution_complete") {
            // Execution complete - posts are now in scheduled_posts table
            setIsGeneratingPost(false);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [campaignId, supabase]);

  // Real-time subscription for scheduled posts
  useEffect(() => {
    if (!campaignId) return;

    const postsChannel = supabase
      .channel(`scheduled-posts-${campaignId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "scheduled_posts",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          console.log("New scheduled post:", payload);
          setScheduledPosts((prev) => [...prev, payload.new]);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "scheduled_posts",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          console.log("Scheduled post updated:", payload);
          setScheduledPosts((prev) =>
            prev.map((post) =>
              post.id === payload.new.id ? payload.new : post
            )
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "scheduled_posts",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          console.log("Scheduled post deleted:", payload);
          setScheduledPosts((prev) =>
            prev.filter((post) => post.id !== payload.old.id)
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(postsChannel);
    };
  }, [campaignId, supabase]);

  // Watch for new messages to detect when AI is generating
  // useEffect(() => {
  //   if (!campaignId) return;

  //   const messagesChannel = supabase
  //     .channel(`messages-${campaignId}-campaign`)
  //     .on(
  //       "postgres_changes",
  //       {
  //         event: "INSERT",
  //         schema: "public",
  //         table: "messages",
  //         filter: `campaign_id=eq.${campaignId}`,
  //       },
  //       (payload) => {
  //         const newMessage = payload.new;
  //         // If user sends a message while not awaiting approval, we're generating
  //         if (newMessage.role === "user" && !campaign?.graph_state?.awaitingApproval) {
  //           setIsGeneratingPost(true);
  //         }
  //       }
  //     )
  //     .subscribe();

  //   return () => {
  //     supabase.removeChannel(messagesChannel);
  //   };
  // }, [campaignId, campaign?.graph_state?.awaitingApproval, supabase]);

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

  // Loading state
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <svg
            className="animate-spin h-10 w-10 text-primary mx-auto mb-4"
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
          <p className="text-neutral-dark">Loading campaign...</p>
        </div>
      </div>
    );
  }

  // Campaign not found
  if (!campaign) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">🔍</div>
          <h2 className="text-2xl font-bold text-bg-dark mb-2">
            Campaign Not Found
          </h2>
          <p className="text-neutral-dark mb-6">
            This campaign doesn&apos;t exist or you don&apos;t have access to
            it.
          </p>
          <button
            onClick={() => router.push("/campaigns")}
            className="px-6 py-2.5 bg-primary text-white rounded-2xl hover:bg-primary-light hover:shadow-lg transition-all shadow-md"
          >
            Back to Campaigns
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl pt-8 sm:pt-12 lg:pt-16">
      {/* Campaign Header */}
      <div className="mb-8 flex items-start justify-between gap-6">
        <div className="flex-1">
          {isEditingTitle ? (
            <div className="flex flex-col gap-4">
              <input
                ref={titleInputRef}
                type="text"
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                onKeyDown={handleTitleKeyDown}
                className="text-3xl font-bold text-bg-dark border-b border-neutral-dark/20 focus:outline-none focus:border-bg-dark bg-transparent pb-2 transition-colors duration-300"
                disabled={isRenaming}
                placeholder="Enter campaign name"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveTitle}
                  disabled={!editedTitle.trim() || isRenaming}
                  className="px-5 py-2 bg-bg-dark text-white text-sm rounded-full hover:bg-bg-dark/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-300"
                >
                  {isRenaming ? "Saving..." : "Save"}
                </button>
                <button
                  onClick={handleCancelEdit}
                  disabled={isRenaming}
                  className="px-5 py-2 text-neutral-dark text-sm hover:text-bg-dark transition-colors duration-300 disabled:opacity-40"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <h1 className="text-3xl font-bold text-bg-dark tracking-tight">
              {campaign.title}
            </h1>
          )}
        </div>

        {/* Three-dot menu */}
        {!isEditingTitle && (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300"
              title="More options"
            >
              <EllipsisVerticalIcon className="w-5 h-5 text-neutral-dark/60" />
            </button>

            {/* Dropdown menu */}
            {showMenu && (
              <div className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-lg py-1 z-10 border border-neutral-dark/10">
                <button
                  onClick={handleRenameClick}
                  className="w-full px-4 py-2.5 text-left text-sm text-bg-dark hover:bg-bg-dark/5 flex items-center gap-3 transition-colors duration-300"
                >
                  <PencilIcon className="w-4 h-4" />
                  <span>Rename</span>
                </button>
                <button
                  onClick={handleDeleteClick}
                  className="w-full px-4 py-2.5 text-left text-sm text-brand-red hover:bg-red-50/50 flex items-center gap-3 transition-colors duration-300"
                >
                  <TrashIcon className="w-4 h-4" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Campaign"
        message="Are you sure you want to delete this campaign?"
        warningMessage="This action cannot be undone. All messages and data associated with this campaign will be permanently deleted."
        confirmText="Delete"
        confirmColor="red"
        isLoading={isDeleting}
      />

      {/* Campaign Details */}
      <div className="space-y-12">
        {/* Show creation date for new campaigns */}
        {!campaign.startDate && !campaign.endDate && campaign.created_at && (
          <div className="pb-8 border-b border-neutral-dark/10">
            <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest mb-3">
              Created
            </div>
            <p className="text-base text-bg-dark font-light">
              {new Date(campaign.created_at).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          </div>
        )}

        {/* Show post preview - either generating or awaiting approval */}
        {/* Hide pending posts if execution is complete to avoid double-showing with scheduled posts */}
        {(isGeneratingPost ||
          (campaign.graph_state?.awaitingApproval &&
            campaign.graph_state?.plan?.posts)) &&
          campaign.graph_state?.currentStep !== "execution_complete" &&
          !campaign.graph_state?.executionResult && (
          <div className="pb-8 border-b border-neutral-dark/10">
            <div className="flex items-center gap-3 mb-4">
              <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest">
                {isGeneratingPost
                  ? "Generating Post"
                  : `Pending Post${
                      campaign.graph_state?.plan?.posts?.length > 1 ? "s" : ""
                    }`}
              </div>
              {isGeneratingPost && (
                <div className="flex items-center gap-1">
                  <span className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"></span>
                  <span
                    className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"
                    style={{ animationDelay: "0.2s" }}
                  ></span>
                  <span
                    className="inline-block w-1.5 h-1.5 bg-primary rounded-full animate-pulse"
                    style={{ animationDelay: "0.4s" }}
                  ></span>
                </div>
              )}
            </div>

            {/* Show generating skeleton or actual posts */}
            {isGeneratingPost && !campaign.graph_state?.plan?.posts ? (
              <div className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm animate-pulse">
                <div className="flex items-start justify-between mb-3">
                  <div className="h-3 w-16 bg-neutral-dark/10 rounded"></div>
                  <div className="h-3 w-24 bg-neutral-dark/10 rounded"></div>
                </div>
                <div className="space-y-2">
                  <div className="h-3 w-full bg-neutral-dark/10 rounded"></div>
                  <div className="h-3 w-5/6 bg-neutral-dark/10 rounded"></div>
                  <div className="h-3 w-4/6 bg-neutral-dark/10 rounded"></div>
                </div>
              </div>
            ) : (
              campaign.graph_state?.plan?.posts && (
                <div className="space-y-4">
                  {campaign.graph_state.plan.posts.map((post, index) => (
                    <div
                      key={index}
                      className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm transition-all duration-300 hover:shadow-md"
                      style={{
                        animation: "fadeIn 0.5s ease-out",
                      }}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <span className="text-xs font-medium text-neutral-dark/60">
                          Post {index + 1}
                        </span>
                        <span className="text-xs text-neutral-dark/40">
                          {post.scheduledFor === "immediately"
                            ? "Ready to post"
                            : new Date(post.scheduledFor).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-bg-dark leading-relaxed whitespace-pre-wrap">
                        {post.content}
                      </p>
                      {campaign.graph_state?.requiredInfo && (
                        <div className="mt-4 pt-4 border-t border-neutral-dark/5">
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <span className="text-neutral-dark/60">
                                Goal:{" "}
                              </span>
                              <span className="text-bg-dark">
                                {campaign.graph_state.requiredInfo.contentGoal?.replace(
                                  /_/g,
                                  " "
                                )}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-dark/60">
                                Audience:{" "}
                              </span>
                              <span className="text-bg-dark">
                                {
                                  campaign.graph_state.requiredInfo
                                    .targetAudience
                                }
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-dark/60">
                                Theme:{" "}
                              </span>
                              <span className="text-bg-dark">
                                {campaign.graph_state.requiredInfo.contentThemes?.replace(
                                  /_/g,
                                  " "
                                )}
                              </span>
                            </div>
                            <div>
                              <span className="text-neutral-dark/60">
                                Schedule:{" "}
                              </span>
                              <span className="text-bg-dark">
                                {campaign.graph_state.requiredInfo.scheduleType}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {!isGeneratingPost && campaign.graph_state?.awaitingApproval && (
              <div className="mt-4 flex items-start gap-2">
                <div className="text-xs text-neutral-dark/60">
                  <span className="inline-block w-2 h-2 bg-yellow-400 rounded-full mr-2 animate-pulse"></span>
                  Awaiting your approval in chat →
                </div>
              </div>
            )}
          </div>
        )}

        {/* Scheduled Posts Section */}
        {scheduledPosts.length > 0 && (
          <div className="pb-8 border-b border-neutral-dark/10">
            <div className="text-[10px] font-medium text-neutral-dark/60 uppercase tracking-widest mb-4">
              Scheduled Posts ({scheduledPosts.length})
            </div>
            <div className="space-y-4">
              {scheduledPosts.map((post, index) => (
                <div
                  key={post.id}
                  className="bg-white border border-neutral-dark/10 rounded-2xl p-5 shadow-sm transition-all duration-300 hover:shadow-md"
                  style={{
                    animation: "fadeIn 0.5s ease-out",
                  }}
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className="text-xs font-medium text-neutral-dark/60">
                      Post {index + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs px-2 py-1 rounded-full ${
                          post.status === "posted"
                            ? "bg-green-100 text-green-700"
                            : post.status === "failed"
                            ? "bg-red-100 text-red-700"
                            : "bg-blue-100 text-blue-700"
                        }`}
                      >
                        {post.status}
                      </span>
                      <span className="text-xs text-neutral-dark/40">
                        {new Date(post.scheduled_for).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-bg-dark leading-relaxed whitespace-pre-wrap">
                    {post.content}
                  </p>
                  {post.metadata && (
                    <div className="mt-4 pt-4 border-t border-neutral-dark/5">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        {post.metadata.goal && (
                          <div>
                            <span className="text-neutral-dark/60">
                              Goal:{" "}
                            </span>
                            <span className="text-bg-dark">
                              {post.metadata.goal.replace(/_/g, " ")}
                            </span>
                          </div>
                        )}
                        {post.metadata.audience && (
                          <div>
                            <span className="text-neutral-dark/60">
                              Audience:{" "}
                            </span>
                            <span className="text-bg-dark">
                              {post.metadata.audience}
                            </span>
                          </div>
                        )}
                        <div>
                          <span className="text-neutral-dark/60">
                            Platform:{" "}
                          </span>
                          <span className="text-bg-dark uppercase">
                            {post.platform}
                          </span>
                        </div>
                        {post.posted_at && (
                          <div>
                            <span className="text-neutral-dark/60">
                              Posted:{" "}
                            </span>
                            <span className="text-bg-dark">
                              {new Date(post.posted_at).toLocaleString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                }
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Placeholder for future data */}
        {!isGeneratingPost &&
          (!campaign.graph_state?.awaitingApproval ||
            !campaign.graph_state?.plan?.posts) &&
          scheduledPosts.length === 0 && (
            <div className="py-12">
              <p className="text-sm text-neutral-dark/60 font-light leading-relaxed">
                Blot will populate assets and campaign specifics here as you chat.
              </p>
            </div>
          )}
      </div>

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
