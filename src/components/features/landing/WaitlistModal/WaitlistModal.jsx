"use client";

import { useState } from "react";
import { Modal, Button, Input } from "@/components/ui";

export default function WaitlistModal({ isOpen, onClose }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const close = () => {
    onClose();
    // Reset for the next open
    setStatus("idle");
    setError("");
    setMessage("");
    setEmail("");
  };

  const handleJoin = async () => {
    if (!email.includes("@")) {
      setError("Please enter a valid email.");
      return;
    }

    setStatus("sending");
    setError("");

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Something went wrong.");
      }
      setMessage(data.message || "You're on the list.");
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title="Join the waitlist" showCloseButton>
      {status === "sent" ? (
        <div className="text-center py-2">
          <p className="text-ink font-medium mb-1">You're on the list.</p>
          <p className="text-slate text-sm mb-5">{message}</p>
          <Button variant="primary" size="md" onClick={close} className="w-full">
            Done
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-slate text-sm">
            Blot is invite-only for now. Drop your email and we'll reach out when
            your spot opens up.
          </p>
          <Input
            label={
              <>
                Your email <span className="text-apricot">*</span>
              </>
            }
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleJoin();
            }}
          />
          {error && <p className="text-sm text-apricot">{error}</p>}
          <Button
            variant="primary"
            size="md"
            onClick={handleJoin}
            loading={status === "sending"}
            disabled={!email.trim()}
            className="w-full"
          >
            Join waitlist
          </Button>
        </div>
      )}
    </Modal>
  );
}
