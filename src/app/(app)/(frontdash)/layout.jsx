"use client";

import { useParams, usePathname } from "next/navigation";
import ResizableLeftNavMenu from "@/components/nav/ResizableLeftNavMenu";
import ResizableChatInterface from "@/components/chat/ResizableChatInterface";

export default function FrontDashLayout({ children }) {
  // Get URL parameters
  const params = useParams(); // Gets dynamic route params like [campaignId]
  const pathname = usePathname(); // Gets the current pathname
  const { campaignId } = params;

  console.log("URL Params:", params);
  console.log("Pathname:", pathname);

  // Check if we're on the create page
  const isCreatePage = pathname?.includes("/create");

  return (
    <div className="flex h-full bg-gray-50">
      {/* Resizable Left Navigation Menu */}
      <ResizableLeftNavMenu />

      {/* Main Dashboard Content Area */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>

      {/* Resizable Chat Interface - Hide on create page */}
      {!isCreatePage && <ResizableChatInterface campaignId={campaignId} />}
    </div>
  );
}
