"use client";

import { Modal } from "@/components/ui";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * What has to be in place for the Results number to mean anything.
 *
 * Written as the reason each one matters, not as a checklist of settings — a
 * user staring at "$0 made back" needs to know which piece is missing and what
 * it does. Each one that the user can act on links straight to the panel that
 * fixes it, so the answer to "how do I fix this" is one click, not a hunt.
 */
const REQUIREMENTS = [
  {
    name: "Meta connected",
    why: "Blot reads spend, conversions, and sales from your ad account. Disconnect it and results stop counting.",
    action: { label: "Connect Meta", panel: "settings", data: { tab: "integrations" } },
  },
  {
    name: "Products with pricing",
    why: "Price and average order value are what a conversion is worth. Without them a lead or a signup counts as $0.",
    action: { label: "Add pricing", panel: "products" },
  },
  {
    name: "Landing page and product type",
    why: "They tell Blot what the campaign is selling, so the right conversion event is read as the result.",
    action: { label: "Add product details", panel: "products" },
  },
  {
    // No link on purpose: there is nothing for the user to go and do. Saying so
    // is more useful than sending them somewhere to look for a setting that
    // doesn't exist.
    name: "Products attached to campaigns",
    why: "Nothing to do here. As long as your products are added, Blot asks which one a campaign is for while you build it, and connects it for you.",
    action: null,
  },
];

export default function ChallengeRequirements({ isOpen, onClose }) {
  const { openPanel } = useWorkspace();

  const go = (action) => {
    onClose();
    openPanel(action.panel, action.data);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="What results need to track"
      showCloseButton
      maxWidth="max-w-md"
    >
      <p className="text-sm leading-relaxed text-slate">
        Selling products is read straight from Meta. For leads, signups, and traffic there
        is no reported dollar value, so Blot values each conversion using your own pricing.
      </p>

      <dl className="mt-4 space-y-3.5">
        {REQUIREMENTS.map((item) => (
          <div key={item.name}>
            <dt className="text-sm font-semibold text-ink">{item.name}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-slate">
              {item.why}
              {item.action ? (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={() => go(item.action)}
                    className="font-medium text-plum underline underline-offset-2 transition-opacity hover:opacity-80"
                  >
                    {item.action.label}
                  </button>
                </>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-4 border-t border-slate/10 pt-3 text-xs leading-relaxed text-slate">
        Anything missing counts as zero here rather than being estimated. We go through your
        account with you at the end of the term either way.
      </p>
    </Modal>
  );
}
