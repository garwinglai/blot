"use client";

import { Modal } from "@/components/ui";
import EditNodeForm from "./EditNodeForm";
import DeleteNodeConfirm from "./DeleteNodeConfirm";
import { deleteCopy } from "./nodeEdit";

const EDIT_NOUN = { campaign: "campaign", adset: "ad set", ad: "ad" };

/**
 * What the pencil on the campaign, an ad set or an ad row opens: rename it, move an ad
 * to another ad set, or delete it. One dialog with two steps, so a delete is always one
 * deliberate confirm away from the form and never one click from the tree.
 *
 * The form is keyed by the node, so opening a different row starts from that row's
 * name rather than whatever was typed into the last one.
 */
export default function EditNodeModal({ edit }) {
  const { target, step, busy, error } = edit;
  const deleting = step === "delete";
  const title = !target ? "" : deleting ? deleteCopy(target).title : `Edit ${EDIT_NOUN[target.kind]}`;

  return (
    <Modal isOpen={!!target} onClose={edit.close} title={title} showCloseButton darkBackdrop maxWidth="max-w-sm" closeOnBackdrop={!busy}>
      {target && (deleting ? (
        <DeleteNodeConfirm target={target} busy={busy} error={error} onConfirm={edit.confirmDelete} onBack={edit.back} />
      ) : (
        <EditNodeForm
          key={target.kind === "campaign" ? "campaign" : target.kind === "adset" ? `set-${target.index}` : `ad-${target.adIndex}`}
          target={target}
          busy={busy}
          error={error}
          onSave={edit.save}
          onAskDelete={edit.askDelete}
          onCancel={edit.close}
        />
      ))}
    </Modal>
  );
}
