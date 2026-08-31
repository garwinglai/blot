"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import { hostOf, isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";

/**
 * "Is this your website?" — the cheapest question in the flow and the one that
 * saves the most money.
 *
 * ⚠️ IT IS ASKED BEFORE THE EXPENSIVE READ, NOT AFTER. Everything downstream —
 * the crawl, the page audit, the industry that ends up declaring Meta's special
 * ad categories — is built on this address being right. One mistyped domain
 * without this card means a visitor watches Blot spend a minute analysing a
 * stranger's business and then has to be told to start again.
 *
 * ⚠️ "NO" EDITS IN PLACE. Sending them back to step one would make them retype
 * an email they already gave us, which reads as the flow losing their work.
 *
 * ⚠️ RE-ENTERING THE SAME ADDRESS RE-SHOWS THE CARD RATHER THAN DOING NOTHING.
 * The server correctly treats an unchanged URL as a no-op — nothing to re-read,
 * nothing to re-pay for — but the card stayed in its edit box, so from the
 * visitor's side the button did nothing at all. Closing the editor on success
 * is what makes "the same answer" look like an answer.
 *
 * ⚠️ AND THE FIELD IS type="text". Native url validation demands a scheme, so
 * `<input type="url">` silently refused "acme.com" with a browser tooltip before
 * the handler ran — while the API accepted it happily.
 */
export default function ConfirmSiteCard({ identity, websiteUrl, onConfirm, onCorrect, busy }) {
  const [editing, setEditing] = useState(false);
  const [site, setSite] = useState(websiteUrl || "");

  const normalized = normalizeWebUrl(site.trim());
  const siteOk = isWebUrl(normalized);

  const submitCorrection = async (e) => {
    e.preventDefault();
    if (!siteOk || busy) return;
    await onCorrect(normalized);
    // Whether the address changed or not, the question has been answered — so
    // the editor closes and the card comes back with whatever Blot now has.
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="rounded-lg border border-silver/40 bg-raised p-4">
        <p className="text-sm text-ink">What is the right address?</p>
        <form className="mt-3 flex gap-2" onSubmit={submitCorrection}>
          <Input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={site}
            onChange={(e) => setSite(e.target.value)}
            placeholder="yourstore.com"
            disabled={busy}
            autoFocus
          />
          <button
            type="submit"
            disabled={!siteOk || busy}
            className="shrink-0 rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Reading..." : "Check"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-silver/40 bg-raised p-4">
      <div className="flex items-start gap-3">
        {/* A plain <img>, not next/image: the logo lives on a stranger's own CDN
            and next/image needs every host whitelisted in next.config ahead of
            time, which is impossible for a domain we learn about at runtime. */}
        {identity?.logo_url ? (
          <img
            src={identity.logo_url}
            alt=""
            className="h-10 w-10 shrink-0 rounded-md object-contain"
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">
            {identity?.name || hostOf(websiteUrl)}
          </p>
          <p className="text-xs text-slate">{hostOf(websiteUrl)}</p>
          {identity?.one_liner && (
            <p className="mt-2 text-sm leading-relaxed text-slate">{identity.one_liner}</p>
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-ink">Is this your website?</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          Yes, that&apos;s us
        </button>
        <button
          type="button"
          onClick={() => setEditing(true)}
          disabled={busy}
          className="rounded-md border border-silver/50 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-ink/5 disabled:opacity-50"
        >
          No, fix the address
        </button>
      </div>
    </div>
  );
}
