"use client";

import { useEffect, useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import ResizableLeftNavMenu from "@/components/nav/ResizableLeftNavMenu";
import ResizableChatInterface from "@/components/chat/ResizableChatInterface";

export default function FrontDashLayout({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  
  // Get URL parameters
  const params = useParams(); // Gets dynamic route params like [campaignId]
  const pathname = usePathname(); // Gets the current pathname
  const { campaignId } = params;

  // Protect this layout - redirect to sign-in if not authenticated
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error || !user) {
          console.log("🔍 No authenticated user found, redirecting to sign-in");
          router.push("/sign-in");
          return;
        }

        setIsAuthenticated(true);
        setIsLoading(false);
      } catch (error) {
        console.error("Auth check failed:", error);
        router.push("/sign-in");
      }
    };

    checkAuth();
  }, [router]);

  console.log("URL Params:", params);
  console.log("Pathname:", pathname);

  // Show loading state while checking authentication
  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-50">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  // Only render content if authenticated
  if (!isAuthenticated) {
    return null;
  }

  // Check if we're on the create page
  const isCreatePage = pathname?.includes("/create");

  return (
    <div className="flex h-full bg-bg-light">
      {/* Resizable Left Navigation Menu */}
      <ResizableLeftNavMenu />

      {/* Subtle separator */}
      <div className="w-px bg-neutral-dark/10 my-12" />

      {/* Main Dashboard Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-16 py-12">{children}</div>
      </div>

      {/* Subtle separator */}
      {!isCreatePage && <div className="w-px bg-neutral-dark/10 my-12" />}

      {/* Resizable Chat Interface - Hide on create page */}
      {!isCreatePage && <ResizableChatInterface campaignId={campaignId} />}
    </div>
  );
}
