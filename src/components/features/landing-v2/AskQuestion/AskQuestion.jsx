"use client";

import { useState } from "react";
import { Modal, Button, Input, TextArea } from "@/components/ui";

export default function AskQuestionModal({ isOpen, onClose }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const [error, setError] = useState("");

  const close = () => {
    onClose();
    // Reset for the next open
    setStatus("idle");
    setError("");
    setEmail("");
    setMessage("");
  };

  const handleSend = async () => {
    if (!email.includes("@")) {
      setError("Please enter a valid email.");
      return;
    }
    if (!message.trim()) {
      setError("Please include your question.");
      return;
    }

    setStatus("sending");
    setError("");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Something went wrong.");
      }
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title="Ask us anything" showCloseButton>
      {status === "sent" ? (
        <div className="text-center py-2">
          <p className="text-ink font-medium mb-1">Thanks, your question is on its way.</p>
          <p className="text-slate text-sm mb-5">We'll get back to you by email soon.</p>
          <Button variant="primary" size="md" onClick={close} className="w-full">
            Done
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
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
          />
          <TextArea
            label={
              <>
                Your question <span className="text-apricot">*</span>
              </>
            }
            rows={4}
            placeholder="What would you like to know?"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          {error && <p className="text-sm text-apricot">{error}</p>}
          <Button
            variant="primary"
            size="md"
            onClick={handleSend}
            loading={status === "sending"}
            disabled={!email.trim() || !message.trim()}
            className="w-full"
          >
            Send
          </Button>
        </div>
      )}
    </Modal>
  );
}
