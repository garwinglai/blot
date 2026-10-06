"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui";
import { DONE_FOR_YOU } from "@/content/doneForYou";
import DoneForYouForm from "./DoneForYouForm";

/**
 * The form in a modal. With `prefill`, it first asks the server what the signed-in
 * account already knows (name, business, website, survey answers) so the in-app
 * request is close to one click. The form mounts only once that answer is back,
 * so the fields start filled instead of flashing empty.
 *
 * A failed prefill is not an error: the form just opens empty.
 *
 * heightClass switches Modal to its scrolling layout: eight fields do not fit a
 * phone screen, and the default layout does not scroll.
 */
export default function DoneForYouModal({ isOpen, onClose, prefill = false, origin = "landing" }) {
  const [initial, setInitial] = useState(prefill ? null : {});

  useEffect(() => {
    if (!isOpen || !prefill || initial) return;
    let live = true;
    fetch("/api/done-for-you")
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((data) => live && setInitial(data || {}));
    return () => {
      live = false;
    };
  }, [isOpen, prefill, initial]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={DONE_FOR_YOU.form.title} maxWidth="max-w-md" heightClass="max-h-[90vh]" showCloseButton>
      {initial ? (
        <DoneForYouForm initial={initial} origin={origin} />
      ) : (
        <p className="py-10 text-center text-sm text-slate">Loading your details...</p>
      )}
    </Modal>
  );
}
