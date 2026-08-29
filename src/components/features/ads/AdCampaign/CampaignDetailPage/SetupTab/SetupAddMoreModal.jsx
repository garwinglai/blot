"use client";

import { Modal, Button } from "@/components/ui";
import { RectangleGroupIcon, PhotoIcon } from "@heroicons/react/24/outline";

/**
 * "Add more" on a LIVE campaign.
 *
 * ⚠️ IT HANDS THE JOB TO BLOT INSTEAD OF CREATING AN EMPTY BOX, AND THAT IS THE HONEST
 * SHAPE OF IT. On a draft, "add an ad set" PATCHes plan_data and a blank card appears for
 * the owner to fill in at their leisure — nothing exists on Meta until push. Live, a new ad
 * set is a real object that needs targeting, a budget and at least one ad before it can do
 * anything, and a new ad needs a creative that does not exist yet. Blot has the tools for
 * exactly that conversation (it can generate the creative, write the copy and push the ad),
 * and this rail has none of them. A button that opened a blank card here would be promising
 * something it cannot finish.
 *
 * The consequence worth naming: adding an ad to a live ad set restarts its learning phase.
 * Said here rather than after the fact, and not used to block anything.
 */
export default function SetupAddMoreModal({ isOpen, onClose, onAsk, adSetName }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add to this campaign" showCloseButton maxWidth="max-w-md">
      <p className="text-[13px] text-slate mb-4 leading-relaxed">
        This campaign is live, so anything new goes straight to Meta. Blot builds it with you
        and you approve before it ships.
      </p>

      <div className="space-y-2">
        <Choice
          icon={<PhotoIcon className="w-5 h-5" />}
          title="Add an ad"
          body={
            adSetName
              ? `A new creative in ${adSetName}. Blot writes the copy and makes the image with you. Adding an ad restarts that ad set's learning phase.`
              : "A new creative in one of your ad sets. Blot writes the copy and makes the image with you. Adding an ad restarts that ad set's learning phase."
          }
          onClick={() => onAsk("I want to add a new ad to this campaign. Which ad set should it go in, and what should we test?")}
        />
        <Choice
          icon={<RectangleGroupIcon className="w-5 h-5" />}
          title="Add an ad set"
          body="A new audience or placement to test. Blot works out the targeting and budget split first, because a new ad set divides delivery with the ones already running."
          onClick={() => onAsk("I want to add a new ad set to this campaign. What audience should we test, and what does it do to my budget split?")}
        />
      </div>

      <div className="mt-5 flex items-center justify-end">
        <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}

function Choice({ icon, title, body, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-start gap-3 rounded-lg border border-slate/15 px-3.5 py-3 text-left transition-colors hover:border-plum/40 hover:bg-plum/[0.03]"
    >
      <span className="mt-0.5 shrink-0 text-plum">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-slate">{body}</span>
      </span>
    </button>
  );
}
