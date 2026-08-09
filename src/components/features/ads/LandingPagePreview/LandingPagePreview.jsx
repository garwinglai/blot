"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import PreviewPage from "./PreviewPage";

/**
 * The page behind a landing-page recommendation, opened wherever the owner is reading it — the
 * analysis report, the pre-launch Review, the plan card in chat, or a page Blot just read in chat.
 *
 * Blot cannot change anyone's landing page, so this is a VIEWER, not an editor: the page as it is
 * right now on the left, what Blot would change on the right, and clicking a recommendation takes
 * the page to the spot it's about. There is deliberately no "after" mockup — Blot would have to
 * invent it, and an invented screenshot of a page the owner never approved is worse than none.
 *
 * `source.request` names something the owner OWNS (a ledger item, a plan) or carries a pass this
 * server signed. The client never names a URL, so this can't be used as a scraping proxy.
 *
 * @param {Object} source
 * @param {Object} source.request   POST body: { itemId } | { planId } | { pass }
 * @param {string} source.title     what the recommendations are about
 * @param {string} [source.detail]  one line of context under the title
 * @param {string} [source.url]     the page, for the open-it-yourself link
 * @param {Array}  [source.findings] [{ label, issue, viewport, section }] — listed beside the page
 */
export default function LandingPagePreview({ isOpen, onClose, source }) {
  const [state, setState] = useState({ status: "idle" });
  const requested = useRef(null);

  const key = JSON.stringify(source?.request || null);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/landing-page/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(source.request),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't load the page.");
      setState({ status: "ready", ...data });
    } catch (err) {
      setState({ status: "error", error: err.message });
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch once per open. The page is scraped live, so re-opening after the owner has changed
  // something shows the change — that's the point of not caching it in component state forever.
  useEffect(() => {
    if (!isOpen || !source?.request) return;
    if (requested.current === key) return;
    requested.current = key;
    load();
  }, [isOpen, key, load, source?.request]);

  useEffect(() => {
    if (!isOpen) requested.current = null;
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Your landing page" maxWidth="max-w-6xl" heightClass="h-[92vh]" showCloseButton>
      {/* h-full + min-h-0: the two columns scroll themselves, so the modal body must not. */}
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-slate/12 pb-3">
          <p className="text-[13px] font-semibold leading-snug text-ink">{source?.title}</p>
          {source?.detail && <p className="mt-1 text-[12px] leading-relaxed text-ink/55">{source.detail}</p>}
          {source?.url && (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-plum transition-colors hover:text-plum/80"
            >
              Open the real page
              <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="min-h-0 flex-1 pt-4">
          {state.status === "loading" && (
            <div className="flex h-full gap-4" aria-busy="true" aria-label="Loading your page">
              <div className="flex-1 animate-pulse rounded-lg bg-slate/10" />
              <div className="hidden w-[280px] shrink-0 animate-pulse rounded-lg bg-slate/10 md:block" />
            </div>
          )}

          {state.status === "error" && (
            <div className="rounded-lg border border-slate/12 bg-slate/[0.03] px-4 py-6 text-center">
              <p className="text-[13px] text-ink">{state.error}</p>
              <p className="mt-1 text-[12px] text-ink/55">
                You can still open the page yourself and check the parts Blot described.
              </p>
              <button
                type="button"
                onClick={load}
                className="mt-3 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
              >
                Try again
              </button>
            </div>
          )}

          {state.status === "ready" && (
            <PreviewPage views={state.views} findings={source?.findings || []} />
          )}
        </div>
      </div>
    </Modal>
  );
}
