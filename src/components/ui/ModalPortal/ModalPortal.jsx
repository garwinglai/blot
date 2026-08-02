"use client";

import { createPortal } from "react-dom";

/**
 * Portals its children to document.body so a modal overlay escapes whatever
 * stacking context it was declared in. Without this, an overlay rendered inside
 * the workspace (which sits in a `z-10` container) can never paint above the app
 * chrome — the sidebar (z-[70]) and bottom dock (z-[90]) — no matter how high
 * its own z-index. Every full-screen modal should render its overlay through
 * this and sit at z-[100] or above.
 *
 * The shared <Modal> already portals internally; use this to give the same
 * escape hatch to the app's ad-hoc overlay modals.
 */
export default function ModalPortal({ children }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
