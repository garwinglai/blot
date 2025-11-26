"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";

export default function AdminEmailPage() {
  const [testEmail, setTestEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [results, setResults] = useState(null);
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  const handleTestEmail = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });
    setResults(null);

    try {
      const response = await fetch("/api/admin/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "test", email: testEmail }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: "success",
          text: "Test email sent successfully!",
        });
        setTestEmail("");
      } else {
        setMessage({
          type: "error",
          text: data.error || "Failed to send test email",
        });
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "Failed to send test email. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSendAll = async () => {
    if (
      !confirm(
        "Are you sure you want to send emails to all contacts? This action cannot be undone."
      )
    ) {
      return;
    }

    setLoading(true);
    setMessage({ type: "", text: "" });
    setResults(null);
    setProgress({ current: 0, total: 0 });

    try {
      // Estimate total emails from Supabase
      const supabase = createClient();
      const { count } = await supabase
        .from("waitlist")
        .select("*", { count: "exact", head: true });
      
      const totalEmails = count || 0;
      setProgress({ current: 0, total: totalEmails });

      // Start sending emails
      const response = await fetch("/api/admin/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "send-all" }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: "success",
          text: data.message || "Emails sent successfully!",
        });
        setResults(data);
        setProgress({ current: data.sent, total: totalEmails });
      } else {
        setMessage({
          type: "error",
          text: data.error || "Failed to send emails",
        });
        if (data.details) {
          console.error("Error details:", data.details);
        }
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "Failed to send emails. Please try again.",
      });
      console.error("Error:", error);
    } finally {
      setLoading(false);
      setProgress({ current: 0, total: 0 });
    }
  };

  return (
    <div className="min-h-screen bg-bg-light p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-bg-dark mb-8">
          Send Rebrand Announcement
        </h1>

        {/* Test Email Section */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">Send Test Email</h2>
          <form onSubmit={handleTestEmail} className="space-y-4">
            <div>
              <label
                htmlFor="test-email"
                className="block text-sm font-medium text-gray-700 mb-2"
              >
                Email Address
              </label>
              <input
                id="test-email"
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="your@email.com"
                required
                disabled={loading}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-bg-dark/50 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2 bg-bg-dark text-white rounded-lg hover:bg-bg-dark/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Sending..." : "Send Test Email"}
            </button>
          </form>
        </div>

        {/* Send All Section */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">Send to All Contacts</h2>
          <p className="text-sm text-gray-600 mb-4">
            This will send the rebrand announcement email to all contacts in your
            waitlist database.
          </p>
          <button
            onClick={handleSendAll}
            disabled={loading}
            className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Sending..." : "Send to All Contacts"}
          </button>
        </div>

        {/* Progress Display */}
        {loading && progress.total > 0 && (
          <div className="bg-white rounded-lg shadow p-6 mb-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
              <h3 className="text-lg font-semibold">Sending Emails...</h3>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm text-gray-600">
                <span>Sending to {progress.total} contacts</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2.5">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300 animate-pulse"
                  style={{ width: "50%" }}
                ></div>
              </div>
              <p className="text-sm text-gray-700 font-medium mt-3">
                Rate: 2 emails every 3 seconds
              </p>
              <p className="text-sm text-gray-600">
                Estimated time: ~{Math.ceil((progress.total / 2) * 3 / 60)} minutes
              </p>
              <p className="text-xs text-amber-600 mt-2">
                ⚠️ Please keep this page open until sending completes
              </p>
            </div>
          </div>
        )}

        {/* Message Display */}
        {message.text && (
          <div
            className={`p-4 rounded-lg mb-6 ${
              message.type === "success"
                ? "bg-green-50 text-green-800 border border-green-200"
                : "bg-red-50 text-red-800 border border-red-200"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Results Display */}
        {results && (
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold mb-4">Send Results</h3>
            <div className="space-y-2">
              <p>
                <strong>Sent:</strong> {results.sent} emails
              </p>
              {results.total && (
                <p>
                  <strong>Total:</strong> {results.total} contacts
                </p>
              )}
              {results.failed > 0 && (
                <p className="text-red-600">
                  <strong>Failed:</strong> {results.failed} emails
                </p>
              )}
              {results.errors && results.errors.length > 0 && (
                <div className="mt-4">
                  <p className="font-semibold mb-2">Errors:</p>
                  <ul className="list-disc list-inside text-sm text-red-600">
                    {results.errors.slice(0, 10).map((error, index) => (
                      <li key={index}>
                        {error.email}: {error.error}
                      </li>
                    ))}
                    {results.errors.length > 10 && (
                      <li>... and {results.errors.length - 10} more</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

