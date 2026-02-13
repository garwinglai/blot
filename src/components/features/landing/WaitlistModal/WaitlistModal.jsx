"use client";

import { useState } from "react";
import { Button, Input, Modal, ErrorMessage, CountdownTimer } from "@/components/ui";
import { CONFIG } from "@/content";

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
          text: data.alreadyExists ? data.message : "Successfully joined! Check your email.",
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
      title={
        <div className="flex flex-col items-start gap-1">
          <span>
            Launching on{" "}
            {CONFIG.launchDate.toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "America/Los_Angeles",
            })}{" "}
            (PST)
          </span>
          <div className="bg-slate/10 rounded-lg px-3 py-2">
            <CountdownTimer targetDate={CONFIG.launchDate} size="small" />
          </div>
        </div>
      }
      showCloseButton
      darkBackdrop
      glow
    >
      <div className="space-y-4">
        <p className="text-slate">Sign up now for free usage during our Early Access release.</p>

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
