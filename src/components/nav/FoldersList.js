"use client";

import { useState } from "react";

export default function FoldersList() {
  const [chatHistory] = useState([
    {
      id: 1,
      title: "Run Facebook ads for $100",
    },
    {
      id: 2,
      title: "3 week social media campaign",
    },
    {
      id: 3,
      title: "Email sequence for leads",
    },
    {
      id: 4,
      title: "Google Ads setup",
    },
    {
      id: 5,
      title: "Influencer outreach campaign",
    },
  ]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-3">
        {chatHistory.map((chat, index) => (
          <div key={chat.id}>
            <div className="p-3 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors duration-150 group border border-transparent hover:border-gray-200 hover:shadow-sm">
              <h3 className="text-sm font-medium text-gray-900 line-clamp-1 group-hover:text-blue-600 transition-colors">
                {chat.title}
              </h3>
            </div>
            {index < chatHistory.length - 1 && (
              <div className="my-2 border-t border-gray-100"></div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
