"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import InfoPopover from "@/components/ui/InfoPopover";

export default function Billing() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const infoItems = [
    { label: "Early access", text: "you're using Lumi for free as an early adopter." },
    { label: "Thank you", text: "we appreciate you trying out Lumi and helping us build something great." },
    { label: "No charges", text: "your account will remain free during early access." },
  ];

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
          <h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">
            Billing & subscription
          </h1>
          <div className="text-neutral-dark flex items-center gap-2">
            <InfoPopover items={infoItems} />
            <span>Manage your subscription and billing information.</span>
          </div>
        </div>

        {/* Plan */}
        <div className="mb-12 max-w-sm">
          <div className="mb-4">
            <h2 className="text-xl font-light text-bg-dark">Plan</h2>
          </div>
          <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-light text-bg-dark">Early access</h3>
                <p className="text-sm text-neutral-dark">Free usage</p>
              </div>
              <span className="text-2xl font-light text-primary">$0</span>
            </div>
          </div>
        </div>

        {/* Usage Stats */}
        <div className="max-w-sm">
          <div className="mb-4">
            <h2 className="text-xl font-light text-bg-dark">Usage this month</h2>
          </div>
          <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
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
