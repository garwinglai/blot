"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";
import CreditsPanel from "./CreditsPanel";
import FreeDaysPanel from "./FreeDaysPanel";

const TABS = [
  { id: "credits", label: "Credits" },
  { id: "days", label: "Free days" },
];

/**
 * One account, two things you can hand it. The tabs exist because these are the
 * same decision — "give this person more room" — reached from the same row, and
 * they used to be one screen and one CLI script nobody remembered.
 *
 * Each panel owns its own state and submit. Nothing is shared but the user.
 */
export default function AdjustModal({ user, onClose, onDone }) {
  const [tab, setTab] = useState("credits");

  return (
    <Modal isOpen onClose={onClose} title="Adjust" showCloseButton>
      <p className="text-sm text-slate mb-4">{user.email}</p>

      <div className="flex gap-1 mb-5 p-1 rounded-lg bg-slate/10 w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              tab === t.id ? "bg-cream text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "credits" ? (
        <CreditsPanel user={user} onClose={onClose} onDone={onDone} />
      ) : (
        <FreeDaysPanel user={user} onClose={onClose} onDone={onDone} />
      )}
    </Modal>
  );
}
