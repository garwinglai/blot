"use client";

import { useState, useEffect } from "react";
import { createClient } from "../utils/supabase/client";
import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";

export default function Home() {
  // Redirect authenticated users to campaigns
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");

  // If user is authenticated, they will be redirected by useAuthRedirect
  // This return should not be reached for authenticated users
  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to campaigns...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Main Content */}
      {isReady ? <h1>hello world</h1> : <LoadingSpinner />}
    </div>
  );
}
