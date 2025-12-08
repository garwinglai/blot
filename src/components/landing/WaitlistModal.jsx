"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { CONFIG } from "./data";

export default function WaitlistModal({ isOpen, onClose }) {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage({ type: "", text: "" });

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: "success",
          text: data.alreadyExists
            ? data.message
            : "Successfully joined! Check your email.",
        });
        setEmail("");
      } else {
        setMessage({
          type: "error",
          text: data.error || "Something went wrong",
        });
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "Failed to submit. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-ink/80 flex items-center justify-center z-[100] p-4">
      <div
        className="bg-paper rounded-md w-full max-w-md p-6 relative"
        style={{
          boxShadow: `0 0 100px 40px rgba(210, 180, 195, 0.6)`,
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold text-ink">Launching {CONFIG.launchDate}</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-ink/10 rounded transition-colors"
            aria-label="Close modal"
          >
            <XMarkIcon className="w-5 h-5 text-slate" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-4">
          <p className="text-slate">
            Sign up now for free usage during our Early Access release.
          </p>

          {message.type === "success" ? (
            <p className="text-sm font-medium text-plum">{message.text}</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex gap-2">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  required
                  disabled={isSubmitting}
                  className="flex-1"
                />
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  variant="secondary"
                  className="px-6"
                >
                  Join
                </Button>
              </div>

              {message.type === "error" && (
                <p className="text-sm text-red-500">{message.text}</p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
