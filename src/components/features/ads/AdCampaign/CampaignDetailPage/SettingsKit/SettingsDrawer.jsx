"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalPortal } from "@/components/ui/ModalPortal";
import { Button } from "@/components/ui/Button";
import { useDrawerBoundary } from "./DrawerBoundary";

const SLIDE_MS = 220;

/**
 * The one place a setting is edited: a panel that slides in from the right of
 * the panel it belongs to, taking half of it.
 *
 * ⚠️ IT REPLACES BOTH THE DROPDOWNS AND THE MODALS, AND THAT IS THE POINT. The
 * pages had three ways to change a value — a native select, a small modal, and
 * a bare input — so the same action looked different depending on which field
 * you touched, and none of the three had room to say what an option means. One
 * surface, always the same gesture, with space for the explanation that used to
 * be crammed under every field.
 *
 * Half the width is deliberate: the page stays visible behind it, so an edit
 * reads as a change to the thing you are looking at rather than a trip somewhere
 * else. Below 640px it takes the whole boundary, because half of not much is
 * unusable.
 */
export default function SettingsDrawer({
  isOpen, onClose, title, description, children,
  onSave = null, canSave = true, saving = false, error = null, saveLabel = "Save",
}) {
  const boundary = useDrawerBoundary();
  // `present` keeps the drawer mounted through its exit; `shown` drives the
  // transform. Both are needed: unmounting on close would cut the animation off
  // at frame one.
  const panelRef = useRef(null);
  const [present, setPresent] = useState(isOpen);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPresent(true);
      // Paint once at the off-screen position, THEN transition. Setting both in
      // the same frame gives the browser nothing to animate between.
      //
      // ⚠️ BOTH FRAME IDS ARE CANCELLED. Cancelling only the outer one leaves the
      // inner frame armed after a close, and it fires setShown(true) on a drawer
      // that is on its way out — which reads as a flash.
      let inner = 0;
      const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    setShown(false);
    const t = setTimeout(() => setPresent(false), SLIDE_MS);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === "Escape" && !saving) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, saving]);

  /**
   * ⚠️ FOCUS HAPPENS AFTER THE SLIDE, AND WITH preventScroll. An `autoFocus`
   * inside the panel fires while it is still parked off-screen, so the browser
   * scrolls it into view — which moved the entire page sideways and read as the
   * page animating in from the left. Editors opt in with `data-drawer-autofocus`
   * rather than autoFocus, so the drawer decides WHEN, and the browser never
   * decides WHERE.
   */
  useEffect(() => {
    if (!shown) return undefined;
    const t = setTimeout(() => {
      panelRef.current?.querySelector("[data-drawer-autofocus]")?.focus({ preventScroll: true });
    }, SLIDE_MS);
    return () => clearTimeout(t);
  }, [shown]);

  if (!present) return null;

  const body = (
    /* ⚠️ overflow-hidden IS LOAD-BEARING, NOT TIDINESS. The panel waits off-screen
       at translate-x-full, which sits outside this box. Without the clip it adds
       to the BOUNDARY's scrollable width, and anything that scrolls the drawer
       into view — a focus, the browser's own scroll anchoring — drags the whole
       page sideways with it. */
    <div className={`overflow-hidden ${boundary ? "absolute inset-0 z-40 flex justify-end" : "fixed inset-0 z-[100] flex justify-end"}`}>
      <button
        type="button"
        aria-label="Close"
        onClick={() => !saving && onClose()}
        className={`absolute inset-0 cursor-default bg-ink/25 transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex h-full w-full flex-col border-l border-hairline bg-paper shadow-2xl transition-transform duration-200 ease-out sm:w-1/2 sm:min-w-[340px] ${
          shown ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="shrink-0 border-b border-hairline px-5 pb-4 pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold leading-tight text-ink">{title}</h2>
              {description && (
                <p className="mt-1.5 max-w-[52ch] text-[12.5px] leading-relaxed text-slate">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => !saving && onClose()}
              aria-label="Close"
              className="-mr-1.5 -mt-1 shrink-0 rounded-md p-1.5 text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </header>

        <div className="blot-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {error && (
          <p className="shrink-0 border-t border-apricot/30 bg-apricot/10 px-5 py-3 text-[12.5px] text-apricot-deep">
            {error}
          </p>
        )}

        {onSave && (
          <footer className="shrink-0 border-t border-hairline px-5 py-3.5">
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={onSave} disabled={!canSave || saving} loading={saving}>
                {saveLabel}
              </Button>
            </div>
          </footer>
        )}
      </aside>
    </div>
  );

  // Inside the panel when there is one to sit in; otherwise the viewport, so a
  // surface outside the builder still gets a working drawer.
  return boundary ? createPortal(body, boundary) : <ModalPortal>{body}</ModalPortal>;
}
