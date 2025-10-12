"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  SparklesIcon,
  RocketLaunchIcon,
} from "@heroicons/react/24/outline";

export default function NewCampaignPage() {
  const router = useRouter();
  const [campaignName, setCampaignName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!campaignName.trim()) return;

    setIsCreating(true);
    
    try {
      // TODO: API call to create new campaign
      // For now, simulate with a delay and redirect to a new campaign
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Mock: Create a new campaign ID (in real implementation, this would come from the backend)
      const newCampaignId = Math.floor(Math.random() * 1000) + 100;
      
      // Redirect to the new campaign page
      router.push(`/campaigns/${newCampaignId}`);
    } catch (error) {
      console.error("Error creating campaign:", error);
      setIsCreating(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto w-full">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl mb-4">
          <SparklesIcon className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Create New Campaign
        </h1>
        <p className="text-gray-600">
          Start a new marketing campaign with AI assistance
        </p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
        <form onSubmit={handleCreateCampaign} className="space-y-6">
          <div>
            <label htmlFor="campaignName" className="block text-sm font-medium text-gray-700 mb-2">
              Campaign Name
            </label>
            <input
              type="text"
              id="campaignName"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="e.g., Summer Sale Social Media Campaign"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              disabled={isCreating}
              autoFocus
            />
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-blue-900 mb-2">
              💡 What happens next?
            </h3>
            <ul className="text-sm text-blue-800 space-y-1">
              <li>• AI will help you define your campaign objectives</li>
              <li>• You'll set up targeting and budget parameters</li>
              <li>• Get AI-generated content and creative suggestions</li>
              <li>• Launch and monitor your campaign performance</li>
            </ul>
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="flex-1 px-6 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
              disabled={isCreating}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !campaignName.trim()}
              className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium flex items-center justify-center gap-2"
            >
              {isCreating ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                  Creating...
                </>
              ) : (
                <>
                  <RocketLaunchIcon className="w-5 h-5" />
                  Create Campaign
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Quick Start Options */}
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 hover:shadow-md transition-shadow cursor-pointer">
          <h3 className="font-semibold text-gray-900 mb-2">Social Media</h3>
          <p className="text-sm text-gray-600">
            Multi-platform social media campaign
          </p>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 hover:shadow-md transition-shadow cursor-pointer">
          <h3 className="font-semibold text-gray-900 mb-2">Paid Ads</h3>
          <p className="text-sm text-gray-600">
            Google or Facebook advertising campaign
          </p>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 hover:shadow-md transition-shadow cursor-pointer">
          <h3 className="font-semibold text-gray-900 mb-2">Email Marketing</h3>
          <p className="text-sm text-gray-600">
            Automated email sequence or newsletter
          </p>
        </div>
      </div>
    </div>
  );
}

