"use client";

import { useState } from "react";
import { Button, Input, Modal, ErrorMessage } from "@/components/ui";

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
        if (typeof window !== "undefined" && typeof window.fbq === "function") {
          window.fbq("track", "Lead", { content_name: "waitlist" });
        }
        setMessage({
          type: "success",
          text: data.alreadyExists ? data.message : "You're in. Check your email for the next steps.",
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Join the waitlist"
      showCloseButton
      darkBackdrop
      glow
    >
      <div className="space-y-4">
        <p className="text-slate">
          Joining 150+ DTC founders. We'll send a private invite as Early Access opens.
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

            {message.type === "error" && <ErrorMessage message={message.text} />}
          </form>
        )}
      </div>
    </Modal>
  );
}
