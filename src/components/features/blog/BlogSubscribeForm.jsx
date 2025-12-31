"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";

/**
 * Validate email format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export default function BlogSubscribeForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage({ type: "", text: "" });

    // Client-side email validation
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setMessage({ type: "error", text: "Please enter your email address" });
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      setMessage({ type: "error", text: "Please enter a valid email address" });
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: "success",
          text: data.alreadyExists
            ? "You're already subscribed!"
            : "Successfully subscribed!",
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
        text: "Failed to subscribe. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mb-12 p-6 rounded-xl bg-grape/10 border border-grape/20">
      {message.type === "success" ? (
        <p className="text-center font-medium text-plum">{message.text}</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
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
            className="px-8 whitespace-nowrap"
          >
            Subscribe
          </Button>
        </form>
      )}
      {message.type === "error" && (
        <p className="mt-2 text-sm text-red-500 text-center">{message.text}</p>
      )}
    </div>
  );
}
