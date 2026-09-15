"use client";

import { Button, Modal } from "@/components/ui";
import RequirementsList from "./RequirementsList";

/**
 * The step before an OAuth window opens: what the owner needs on the other side,
 * with a link to set up anything missing. Same frame and footer as the dialogs that
 * follow it (ChoiceModal), so connecting reads as one flow rather than three styles.
 *
 * ⚠️ Connect must call onContinue straight from the click. It opens the provider's
 * popup, and browsers refuse a popup opened after an await.
 */
export default function ConnectIntro({ integration, onContinue, onClose }) {
  const { title, description, requirements = [] } = integration.preConnectInfo;

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost" onClick={onClose}>
        Not now
      </Button>
      <Button variant="primary" onClick={() => onContinue()}>
        Connect {integration.name}
      </Button>
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} title={title} showCloseButton maxWidth="max-w-md" footer={footer}>
      {description && <p className="text-[13px] text-slate leading-relaxed mb-4">{description}</p>}
      <RequirementsList requirements={requirements} />
    </Modal>
  );
}
