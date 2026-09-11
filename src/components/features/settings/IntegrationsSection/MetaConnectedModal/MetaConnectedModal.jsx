"use client";

import { Modal } from "@/components/ui/Modal";
import { useTutorial } from "@/contexts/TutorialContext";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";

/**
 * ⚠️ NO SHORTCUT TO CAMPAIGNS DURING THE WELCOME TUTORIAL. The walkthrough's very
 * next step is teaching the owner to reach Campaigns themselves, from the rail or
 * the row in chat, and a button here skips the step it exists to teach. The modal
 * itself stays, because confirming the connection worked is the whole reason it
 * appears. Done is the only way out while the tutorial is running.
 *
 * ⚠️ AND THE WALKTHROUGH HOLDS ITS TONGUE WHILE THIS IS UP. Blot's next response
 * is the three-way "what do you want to try first", which used to arrive and
 * finish behind this dialog. See useMetaModalHold.
 */
export default function MetaConnectedModal({ isOpen, onClose, onGoToCampaigns, account }) {
  const { active: tutorialActive } = useTutorial();
  useMetaModalHold(isOpen);
  const businessName = account?.businessName;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Meta connected" maxWidth="max-w-md">
      <div className="space-y-6">
        <p className="text-sm text-slate leading-relaxed">
          {businessName ? (
            <>
              Connected to <span className="text-ink font-medium">{businessName}</span>. Your live campaigns and account performance are ready to view.
            </>
          ) : (
            "Your live campaigns and account performance are ready to view."
          )}
        </p>
        <div className="flex items-center justify-end gap-1">
          {tutorialActive ? (
            // The only way out mid-tutorial. Styled as the primary action since
            // it is now the only one.
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-on-plum bg-plum rounded-lg hover:bg-plum/90 transition-colors"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-sm text-slate hover:text-ink transition-colors"
              >
                Done
              </button>
              <button
                type="button"
                onClick={onGoToCampaigns}
                className="px-4 py-2 text-sm font-medium text-on-plum bg-plum rounded-lg hover:bg-plum/90 transition-colors"
              >
                View campaigns
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
