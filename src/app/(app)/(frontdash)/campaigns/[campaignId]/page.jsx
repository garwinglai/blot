"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CurrencyDollarIcon,
  ChartBarIcon,
  PencilIcon,
  PlayIcon,
  PauseIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";

export default function CampaignDetailPage() {
  const params = useParams();
  const router = useRouter();
  const campaignId = params.campaignId;
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Mock data - replace with actual API call
    const fetchCampaign = async () => {
      try {
        // Simulate API call
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Mock campaign data based on ID
        const mockCampaigns = {
          "1": {
            id: 1,
            title: "Run Facebook ads for $100",
            status: "active",
            budget: 100,
            spent: 45.5,
            platform: "Facebook",
            startDate: "2024-10-01",
            endDate: "2024-10-31",
            impressions: 12500,
            clicks: 450,
            conversions: 23,
            description:
              "Running targeted Facebook ads to increase brand awareness and drive conversions for Q4 campaign.",
            targetAudience: "18-45 year olds interested in tech and marketing",
            objectives: ["Brand Awareness", "Lead Generation", "Conversions"],
          },
          "2": {
            id: 2,
            title: "3 week social media campaign",
            status: "active",
            budget: 250,
            spent: 120.75,
            platform: "Multi-Platform",
            startDate: "2024-10-05",
            endDate: "2024-10-26",
            impressions: 28000,
            clicks: 980,
            conversions: 67,
            description:
              "Comprehensive social media campaign across Facebook, Instagram, and Twitter to boost engagement.",
            targetAudience: "25-54 year olds, professionals",
            objectives: ["Engagement", "Brand Awareness", "Website Traffic"],
          },
          "3": {
            id: 3,
            title: "Email sequence for leads",
            status: "completed",
            budget: 0,
            spent: 0,
            platform: "Email",
            startDate: "2024-09-15",
            endDate: "2024-10-05",
            impressions: 5000,
            clicks: 850,
            conversions: 145,
            description:
              "Automated email sequence to nurture leads and convert them into customers.",
            targetAudience: "Qualified leads from website",
            objectives: ["Lead Nurturing", "Conversions", "Customer Retention"],
          },
          "4": {
            id: 4,
            title: "Google Ads setup",
            status: "draft",
            budget: 500,
            spent: 0,
            platform: "Google Ads",
            startDate: "2024-11-01",
            endDate: "2024-11-30",
            impressions: 0,
            clicks: 0,
            conversions: 0,
            description:
              "Setting up Google Ads campaign for search and display network to capture high-intent users.",
            targetAudience: "Users searching for marketing automation tools",
            objectives: ["Lead Generation", "Conversions", "ROI"],
          },
          "5": {
            id: 5,
            title: "Influencer outreach campaign",
            status: "planning",
            budget: 1000,
            spent: 0,
            platform: "Instagram",
            startDate: "2024-11-15",
            endDate: "2024-12-15",
            impressions: 0,
            clicks: 0,
            conversions: 0,
            description:
              "Partnering with micro-influencers to promote our product and reach new audiences.",
            targetAudience: "Followers of tech and marketing influencers",
            objectives: ["Brand Awareness", "Reach", "Engagement"],
          },
        };

        const campaignData = mockCampaigns[campaignId];
        if (campaignData) {
          setCampaign(campaignData);
        } else {
          // Campaign not found
          setCampaign(null);
        }
      } catch (error) {
        console.error("Error fetching campaign:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchCampaign();
  }, [campaignId]);

  const getStatusColor = (status) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-700 border-green-200";
      case "paused":
        return "bg-yellow-100 text-yellow-700 border-yellow-200";
      case "completed":
        return "bg-blue-100 text-blue-700 border-blue-200";
      case "draft":
        return "bg-gray-100 text-gray-700 border-gray-200";
      case "planning":
        return "bg-purple-100 text-purple-700 border-purple-200";
      default:
        return "bg-gray-100 text-gray-700 border-gray-200";
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case "active":
        return <PlayIcon className="w-4 h-4" />;
      case "paused":
        return <PauseIcon className="w-4 h-4" />;
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="text-center py-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">
            Campaign Not Found
          </h2>
          <p className="text-gray-600 mb-6">
            The campaign you're looking for doesn't exist or has been removed.
          </p>
          <Link
            href="/campaigns/1"
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            View Campaigns
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full">
      {/* Header */}
      <div className="mb-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2 truncate">
              {campaign.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(
                  campaign.status
                )}`}
              >
                {getStatusIcon(campaign.status)}
                {campaign.status.charAt(0).toUpperCase() +
                  campaign.status.slice(1)}
              </span>
              <span className="text-gray-600 text-sm">{campaign.platform}</span>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <PencilIcon className="w-5 h-5 text-gray-600" />
            </button>
            <button className="p-2 hover:bg-red-50 rounded-lg transition-colors">
              <TrashIcon className="w-5 h-5 text-red-600" />
            </button>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-gray-600">Budget</h3>
            <CurrencyDollarIcon className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">
            ${campaign.budget.toFixed(2)}
          </p>
          {campaign.budget > 0 && (
            <p className="text-sm text-gray-500 mt-1">
              Spent: ${campaign.spent.toFixed(2)}
            </p>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-gray-600">Impressions</h3>
            <ChartBarIcon className="w-5 h-5 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">
            {campaign.impressions.toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-gray-600">Clicks</h3>
            <ChartBarIcon className="w-5 h-5 text-green-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">
            {campaign.clicks.toLocaleString()}
          </p>
          {campaign.impressions > 0 && (
            <p className="text-sm text-gray-500 mt-1">
              CTR: {((campaign.clicks / campaign.impressions) * 100).toFixed(2)}
              %
            </p>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-gray-600">Conversions</h3>
            <ChartBarIcon className="w-5 h-5 text-orange-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">
            {campaign.conversions.toLocaleString()}
          </p>
          {campaign.clicks > 0 && (
            <p className="text-sm text-gray-500 mt-1">
              CVR: {((campaign.conversions / campaign.clicks) * 100).toFixed(2)}
              %
            </p>
          )}
        </div>
      </div>

      {/* Campaign Details */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
        {/* Main Content */}
        <div className="xl:col-span-2 space-y-4 sm:space-y-6">
          {/* Description */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Description
            </h2>
            <p className="text-gray-700">{campaign.description}</p>
          </div>

          {/* Objectives */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Campaign Objectives
            </h2>
            <div className="flex flex-wrap gap-2">
              {campaign.objectives.map((objective, index) => (
                <span
                  key={index}
                  className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm font-medium"
                >
                  {objective}
                </span>
              ))}
            </div>
          </div>

          {/* Target Audience */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Target Audience
            </h2>
            <p className="text-gray-700">{campaign.targetAudience}</p>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-4 sm:space-y-6">
          {/* Timeline */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarIcon className="w-5 h-5 text-blue-600" />
              <h2 className="text-lg font-semibold text-gray-900">Timeline</h2>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-sm text-gray-600">Start Date</p>
                <p className="font-medium text-gray-900">
                  {new Date(campaign.startDate).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
              <div className="border-t border-gray-200 pt-3">
                <p className="text-sm text-gray-600">End Date</p>
                <p className="font-medium text-gray-900">
                  {new Date(campaign.endDate).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Quick Actions
            </h2>
            <div className="space-y-2">
              {campaign.status === "active" && (
                <button className="w-full px-4 py-2 bg-yellow-50 text-yellow-700 rounded-lg hover:bg-yellow-100 transition-colors text-sm font-medium border border-yellow-200">
                  Pause Campaign
                </button>
              )}
              {campaign.status === "paused" && (
                <button className="w-full px-4 py-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition-colors text-sm font-medium border border-green-200">
                  Resume Campaign
                </button>
              )}
              {campaign.status === "draft" && (
                <button className="w-full px-4 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium border border-blue-200">
                  Launch Campaign
                </button>
              )}
              <button className="w-full px-4 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium border border-gray-200">
                Export Report
              </button>
              <button className="w-full px-4 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium border border-gray-200">
                Duplicate Campaign
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

