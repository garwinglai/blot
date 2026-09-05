"use client";

import { useState } from "react";
import { Modal, Button, TextArea } from "@/components/ui";
import { useFeedback } from "@/hooks";

const CONFIG = {
  bug: {
    title: "Report a bug",
    placeholder: "Describe what went wrong...",
    showSteps: true,
    stepsPlaceholder: "What were you doing when the bug occurred?",
    submitLabel: "Submit report",
  },
  note: {
    title: "Leave a note",
    placeholder: "Share your thoughts, ideas, or suggestions...",
    showSteps: false,
    stepsPlaceholder: "",
    submitLabel: "Send note",
  },
  // ⚠️ THE PROMPT ASKS FOR THE PROBLEM, NOT THE FEATURE. "What would you build?"
  // gets a solution someone already designed in their head, and a request like
  // "add a bulk-edit modal" hides the thing worth knowing — that they are editing
  // twelve ads by hand every Monday. The second half of the placeholder is what
  // makes a request rankable against the next one.
  feature: {
    title: "Request a feature",
    placeholder:
      "What are you trying to do, and what makes it hard today? The more specific, the better.",
    showSteps: false,
    stepsPlaceholder: "",
    submitLabel: "Send request",
  },
};

const DONE_COPY = {
  bug: { title: "Bug report submitted", body: "Thank you for your feedback." },
  note: { title: "Note sent", body: "Thank you for your feedback." },
  feature: {
    title: "Request sent",
    body: "We read every one of these, and what the most people ask for is what gets built next.",
  },
};

export default function FeedbackModal({ isOpen, onClose, type = "bug" }) {
  const config = CONFIG[type];
  const done = DONE_COPY[type] || DONE_COPY.note;
  const { submitFeedback, loading } = useFeedback();
  const [message, setMessage] = useState("");
  const [steps, setSteps] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async () => {
    if (!message.trim()) return;

    setError(null);
    const result = await submitFeedback({
      type,
      message,
      stepsToReproduce: config.showSteps ? steps : null,
    });

    if (result.success) {
      setSubmitted(true);
    } else {
      setError(result.error);
    }
  };

  const handleClose = () => {
    setMessage("");
    setSteps("");
    setSubmitted(false);
    setError(null);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title={config.title} showCloseButton>
      {submitted ? (
        <div className="text-center py-4">
          <div className="w-12 h-12 rounded-full bg-plum/10 flex items-center justify-center mx-auto mb-3">
            <span className="text-plum text-xl">&#10003;</span>
          </div>
          <p className="text-sm text-ink font-medium mb-1">{done.title}</p>
          <p className="text-xs text-slate mb-4 max-w-xs mx-auto">{done.body}</p>
          <Button variant="ghost" size="sm" onClick={handleClose}>
            Close
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <TextArea
            label={
              type === "bug"
                ? "What happened?"
                : type === "feature"
                  ? "What do you wish Blot could do?"
                  : "Your note"
            }
            placeholder={config.placeholder}
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            error={error}
          />

          {config.showSteps && (
            <TextArea
              label="Steps to reproduce (optional)"
              placeholder={config.stepsPlaceholder}
              rows={3}
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
            />
          )}

          <div className="flex gap-3 pt-1">
            <Button
              variant="primary"
              onClick={handleSubmit}
              loading={loading}
              disabled={!message.trim()}
              className="flex-1"
            >
              {config.submitLabel}
            </Button>
            <Button variant="ghost" onClick={handleClose} className="flex-1">
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
