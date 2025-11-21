"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import WaitlistCard from "@/components/admin/WaitlistCard";

const AdminDashboard = () => {
  const router = useRouter();

  const handleBackToBlot = () => {
    router.push("/campaigns/create");
  };

  return (
    <div className="p-8">
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={handleBackToBlot}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <ArrowLeftIcon className="w-5 h-5" />
          <span className="text-sm font-medium">Back to Blot</span>
        </button>
      </div>
      <h1 className="text-2xl font-bold mb-6">Admin Dashboard</h1>
      <div className="space-y-6">
        <WaitlistCard />
      </div>
    </div>
  );
};

export default AdminDashboard;

