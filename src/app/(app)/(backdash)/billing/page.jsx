"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

export default function Billing() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function getUser() {
      try {
        const supabase = createClient();
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        setUser(currentUser);
      } catch (error) {
        console.error("Error fetching user:", error);
      } finally {
        setLoading(false);
      }
    }

    getUser();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-light">
        <div className="text-lg font-light text-neutral-dark">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-light">
        <div className="text-center">
          <h1 className="text-2xl font-light text-bg-dark mb-4">
            Access Denied
          </h1>
          <p className="text-neutral-dark">
            Please sign in to view your billing information.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="w-full p-4 sm:p-6 lg:p-8 pt-16 sm:pt-20 lg:pt-24">
        <div className="mb-8">
          <h1 className="text-3xl font-light text-bg-dark tracking-tight mb-3">
            Billing & subscription
          </h1>
          <p className="text-neutral-dark mb-4">
            Manage your subscription and billing information.
          </p>
          <ul className="text-sm text-neutral-dark font-light space-y-2">
            <li>
              • <span className="text-bg-dark">Early access:</span> you're using Lumi for free as an early adopter.
            </li>
            <li>
              • <span className="text-bg-dark">Thank you:</span> we appreciate you trying out Lumi and helping us build something great.
            </li>
            <li>
              • <span className="text-bg-dark">No charges:</span> your account will remain free during early access.
            </li>
          </ul>
        </div>

        <div className="max-w-2xl space-y-4">
          {/* Plan */}
          <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
            <h2 className="text-xl font-light text-bg-dark mb-6">
              Plan
            </h2>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-light text-bg-dark">Early access</h3>
                <p className="text-sm text-neutral-dark">Free usage</p>
              </div>
              <span className="text-2xl font-light text-accent">$0</span>
            </div>
          </div>

          {/* Usage Stats */}
          <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
            <h2 className="text-xl font-light text-bg-dark mb-6">
              Usage this month
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center">
                <div className="text-3xl font-light text-primary mb-2">0</div>
                <div className="text-sm text-neutral-dark font-light">API calls</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-light text-primary mb-2">0</div>
                <div className="text-sm text-neutral-dark font-light">Storage used</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
