"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export default function WaitlistCard() {
  const [waitlist, setWaitlist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [countAnimation, setCountAnimation] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    fetchWaitlist();
  }, []);

  // Set up real-time subscription for waitlist changes
  useEffect(() => {
    const channel = supabase
      .channel("waitlist-changes")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "waitlist",
        },
        (payload) => {
          console.log("New waitlist entry:", payload);
          // Add new entry to the top of the list
          setWaitlist((prev) => {
            if (!prev) return prev;
            // Trigger animation when count increases
            setCountAnimation(true);
            setTimeout(() => setCountAnimation(false), 1000);
            return {
              ...prev,
              waitlist: [payload.new, ...prev.waitlist],
              count: prev.count + 1,
            };
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "waitlist",
        },
        (payload) => {
          console.log("Waitlist entry updated:", payload);
          // Update the entry in the list
          setWaitlist((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              waitlist: prev.waitlist.map((entry) =>
                entry.id === payload.new.id ? payload.new : entry
              ),
            };
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "waitlist",
        },
        (payload) => {
          console.log("Waitlist entry deleted:", payload);
          // Remove the entry from the list
          setWaitlist((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              waitlist: prev.waitlist.filter(
                (entry) => entry.id !== payload.old.id
              ),
              count: prev.count - 1,
            };
          });
        }
      )
      .subscribe();

    // Cleanup subscription on unmount
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  const fetchWaitlist = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/admin/waitlist");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch waitlist");
      }

      setWaitlist(data.data);
    } catch (err) {
      console.error("Error fetching waitlist:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-semibold mb-4">Waitlist</h2>
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="space-y-2">
            <div className="h-4 bg-gray-200 rounded"></div>
            <div className="h-4 bg-gray-200 rounded"></div>
            <div className="h-4 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-semibold mb-4">Waitlist</h2>
        <div className="text-red-600">
          <p className="mb-2">Error loading waitlist: {error}</p>
          <button
            onClick={fetchWaitlist}
            className="text-sm text-blue-600 hover:underline"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!waitlist) {
    return (
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-semibold mb-4">Waitlist</h2>
        <p className="text-gray-500">No waitlist data available</p>
      </div>
    );
  }

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-start mb-6">
        <div className="flex-1">
          <h2 className="text-xl font-semibold mb-4">Waitlist</h2>
          {/* Prominent count display */}
          <div className="flex items-baseline gap-3">
            <div
              className={`transition-all duration-300 ${
                countAnimation ? "scale-110" : "scale-100"
              }`}
            >
              <div className="text-5xl font-bold text-gray-900">
                {waitlist.count}
              </div>
            </div>
            <div className="text-lg text-gray-600 font-medium">
              {waitlist.count === 1 ? "user" : "users"} on waitlist
            </div>
          </div>
          {countAnimation && (
            <div className="mt-2 text-sm text-green-600 font-medium animate-pulse">
              +1 new user joined!
            </div>
          )}
        </div>
        <button
          onClick={fetchWaitlist}
          className="text-sm text-gray-600 hover:text-gray-800 transition-colors"
          title="Refresh"
        >
          ↻
        </button>
      </div>

      {waitlist.count === 0 ? (
        <p className="text-gray-500 text-center py-8">No users on waitlist yet</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Email
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Joined
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {waitlist.waitlist.map((entry) => (
                <tr key={entry.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {entry.email}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(entry.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

