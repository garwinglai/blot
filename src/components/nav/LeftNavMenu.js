"use client";

import { useState } from "react";
import {
  ChevronLeftIcon,
  FolderIcon,
  PlusCircleIcon,
} from "@heroicons/react/24/outline";

export default function LeftNavMenu({ onToggleCollapse, isCollapsed }) {
  const [chatHistory] = useState([
    {
      id: 1,
      title: "Run Facebook ads for $100",
      timestamp: "2 hours ago",
      preview:
        "Create a Facebook ad campaign with $100 budget targeting e-commerce customers",
    },
    {
      id: 2,
      title: "3 week social media campaign",
      timestamp: "1 day ago",
      preview:
        "Design a 3-week social media posting schedule for product launch",
    },
    {
      id: 3,
      title: "Email sequence for leads",
      timestamp: "2 days ago",
      preview:
        "Build a 5-email nurture sequence for new newsletter subscribers",
    },
    {
      id: 4,
      title: "Google Ads setup",
      timestamp: "3 days ago",
      preview:
        "Set up Google Ads campaign for local service business with $200/month budget",
    },
    {
      id: 5,
      title: "Influencer outreach campaign",
      timestamp: "1 week ago",
      preview: "Find and contact 20 micro-influencers in the fitness niche",
    },
  ]);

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
          Folders
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-200 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Folders</h2>
        <button
          onClick={onToggleCollapse}
          className="p-1 hover:bg-gray-100 rounded-md transition-colors duration-200"
          title="Collapse navigation"
        >
          <ChevronLeftIcon className="w-4 h-4 text-gray-500" />
        </button>
      </div>

      {/* Chat History List */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-3">
          {chatHistory.map((chat, index) => (
            <div key={chat.id}>
              <div className="p-3 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors duration-150 group border border-transparent hover:border-gray-200 hover:shadow-sm">
                <div className="flex flex-col">
                  <h3 className="text-sm font-medium text-gray-900 mb-1 line-clamp-1 group-hover:text-blue-600 transition-colors">
                    {chat.title}
                  </h3>
                  <p className="text-xs text-gray-500 mb-2 line-clamp-2">
                    {chat.preview}
                  </p>
                  <span className="text-xs text-gray-400">
                    {chat.timestamp}
                  </span>
                </div>
              </div>
              {index < chatHistory.length - 1 && (
                <div className="my-2 border-t border-gray-100"></div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* New Chat Button - Moved to bottom */}
      <div className="p-4 border-t border-gray-200">
        <button className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 transition-colors duration-200 flex items-center justify-center gap-2">
          <PlusCircleIcon className="w-4 h-4" />
          New Chat
        </button>
      </div>
    </div>
  );
}
