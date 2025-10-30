"use client";

import { useParams } from "next/navigation";
import ResizableLeftNavMenu from "@/components/nav/ResizableLeftNavMenu";
import ResizableChatInterface from "@/components/chat/ResizableChatInterface";

export default function FrontDashLayout({ children }) {
  // Get URL parameters
  const { campaignId } = useParams(); // Gets dynamic route params like [campaignId]

  // Example usage:
  // const campaignId = params.campaignId; // From /campaigns/[campaignId]
  // const queryParam = searchParams.get('paramName'); // From ?paramName=value

  console.log("URL Params:", campaignId);

  return (
    <div className="flex h-full bg-gray-50">
      {/* Resizable Left Navigation Menu */}
      <ResizableLeftNavMenu />

      {/* Main Dashboard Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>

      {/* Resizable Chat Interface */}
      {campaignId != "create" && <ResizableChatInterface campaignId={campaignId} />}
    </div>
  );
}
