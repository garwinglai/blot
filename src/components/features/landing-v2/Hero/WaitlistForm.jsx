"use client";

import { useState } from "react";
import { ArrowRightIcon, CheckIcon } from "@heroicons/react/24/outline";
import { HERO_V2 } from "@/content/landing-v2";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!EMAIL_REGEX.test(email.trim())) {
      setMessage({ type: "error", text: "Please enter a valid email address." });
      return;
    }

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
        if (typeof window !== "undefined" && typeof window.fbq === "function") {
          window.fbq("track", "Lead", { content_name: "waitlist_inline" });
        }
        setMessage({
          type: "success",
          text: data.alreadyExists ? data.message : HERO_V2.successMessage,
        });
        setEmail("");
      } else {
        setMessage({
          type: "error",
          text: data.error || "Something went wrong. Please try again.",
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

  if (message.type === "success") {
    return (
      <div className="w-full max-w-md mx-auto flex items-center justify-center gap-2 px-5 py-3 rounded-full border border-plum/40 bg-plum/5">
        <CheckIcon className="w-4 h-4 text-plum shrink-0" />
        <p className="text-sm font-medium text-plum">{message.text}</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1 p-1 pl-5 rounded-full border border-slate/25 bg-paper/40 backdrop-blur-sm transition-colors focus-within:border-ink/50 focus-within:bg-paper/70"
      >
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={HERO_V2.emailPlaceholder}
          required
          disabled={isSubmitting}
          className="flex-1 bg-transparent border-none outline-none text-sm text-ink placeholder:text-slate/60 py-2 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-coal text-cream text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          <span className="hidden sm:inline">
            {isSubmitting ? "Joining..." : HERO_V2.ctaLabel}
          </span>
          <ArrowRightIcon className="w-4 h-4 sm:hidden" />
        </button>
      </form>
      {message.type === "error" && (
        <p className="mt-2 text-xs font-medium text-ink/80">{message.text}</p>
      )}
    </div>
  );
}
