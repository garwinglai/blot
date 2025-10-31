"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import NavBar from "./NavBar";
import PublicNav from "./PublicNav";

export default function ConditionalNav() {
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Define auth routes that should show PublicNav
  const authRoutes = [
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
  ];

  // Define protected routes that should show NavBar
  const protectedRoutes = [
    "/campaigns/create",
    "/profile",
    "/billing",
    "/branding",
    "/assets",
    "/integrations",
  ];

  // Check if current path is an auth route
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

  // Check if current path is a protected route
  const isProtectedRoute = protectedRoutes.some((route) =>
    pathname.startsWith(route)
  );

  useEffect(() => {
    const checkUser = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        setUser(currentUser);
      } catch (error) {
        console.error("Error checking user:", error);
      } finally {
        setLoading(false);
      }
    };

    checkUser();
  }, []);

  // Show loading state briefly
  if (loading) {
    return <React.Fragment></React.Fragment>;
  }

  // Show NavBar for protected routes
  if (isProtectedRoute) {
    return <NavBar />;
  }

  // Show PublicNav for auth routes only if user is not authenticated
  if (isAuthRoute && !user) {
    return <PublicNav />;
  }

  // For home page and other public routes, show PublicNav if user is not authenticated
  if (!user) {
    return <PublicNav />;
  }

  // If user is authenticated but on a public route, don't show navigation
  // (they should be redirected by useAuthRedirect)
  return <React.Fragment></React.Fragment>;
}
