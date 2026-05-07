"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowPathIcon,
  ArrowUpTrayIcon,
  ShoppingBagIcon,
  XMarkIcon,
  LinkIcon,
  ArrowTopRightOnSquareIcon,
  ExclamationTriangleIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import Modal from "@/components/ui/Modal/Modal";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import MetaCustomAudienceTosModal from "./MetaCustomAudienceTosModal";

/**
 * Settings → Audiences
 *
 * First-class management view for the user's saved customer lists and the
 * Meta audience objects derived from them. Mirrors the intake picker's data
 * but adds:
 *   - Full-list view (not just "top 3")
 *   - Per-audience status chips (standard / value-based / lookalike)
 *   - Resync (Shopify only) + Upload new + Delete
 *   - Last-synced display
 */
export default function AudiencesSection({ onSwitchTab }) {
  // Lists come from the shared SWR cache so the intake audience picker stays
  // in sync — adding / deleting / resyncing here mutates the cache and the
  // intake picker re-renders without a manual reload.
  const { lists, loading, refresh: refreshLists } = useCustomerLists(true);
  const [error, setError] = useState(null);
  const [resyncingId, setResyncingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [listToDelete, setListToDelete] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pullingFromShopify, setPullingFromShopify] = useState(false);
  const [metaTosUrl, setMetaTosUrl] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const fileInputRef = useRef(null);

  const { integrations, refetch: refetchIntegrations } = useIntegrations();
  const shopifyConnected = !!integrations?.find((i) => i.platform === "shopify");
  const metaIntegration = integrations?.find((i) =>
    i.platform === "meta" && i.is_active && i.ad_account_id
  );
  const metaConnected = !!metaIntegration;
  const metaAdAccountId = metaIntegration?.ad_account_id?.replace(/^act_/, "") || null;
  const tosAccepted = !!metaIntegration?.metadata?.custom_audience_tos_accepted_at;
  const hasShopifyList = lists.some((l) => l.source === "shopify");

  // TOS modal — gates Shopify pull / CSV upload when the user hasn't yet
  // accepted Meta's Custom Audience Terms. The modal records acceptance via
  // /api/integrations/meta/accept-tos; afterward the queued action runs.
  // If the user clicks "I've accepted" without actually accepting, the queued
  // action returns subcode 1870090 → server reverts the flag → we re-open
  // the modal with `tosModalError` so the user knows what to fix.
  const [tosModalOpen, setTosModalOpen] = useState(false);
  const [tosModalError, setTosModalError] = useState(null);
  const [pendingAfterTos, setPendingAfterTos] = useState(null);

  const requireTos = useCallback((action) => {
    if (tosAccepted) return action();
    setTosModalError(null);
    setPendingAfterTos(() => action);
    setTosModalOpen(true);
  }, [tosAccepted]);

  // Surface a TOS-not-accepted response from any upload path by re-opening
  // the modal with a clarifying message. Caller passes the original action
  // so the user can re-trigger after completing acceptance on Facebook.
  const reopenTosModal = useCallback((action) => {
    setTosModalError("Meta still isn't recognizing your acceptance. Open the link, complete every step on Facebook, then click I've accepted again.");
    setPendingAfterTos(action ? () => action : null);
    setTosModalOpen(true);
  }, []);

  const handleTosAccepted = useCallback(async () => {
    // Refresh integrations so metadata.custom_audience_tos_accepted_at is
    // available locally on the next render.
    await refetchIntegrations?.();
    if (pendingAfterTos) {
      const next = pendingAfterTos;
      setPendingAfterTos(null);
      next();
    }
  }, [refetchIntegrations, pendingAfterTos]);

  const handleResync = async (id) => {
    setResyncingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/customer-lists/${id}/resync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Resync failed");
      await refreshLists();
    } catch (err) {
      setError(err.message || "Resync failed");
    } finally {
      setResyncingId(null);
    }
  };

  const handleDelete = async () => {
    if (!listToDelete) return;
    setDeletingId(listToDelete.id);
    try {
      const res = await fetch(`/api/customer-lists/${listToDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Delete failed");
      }
      await refreshLists();
      setListToDelete(null);
    } catch (err) {
      setError(err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  // Pull customer list fresh from Shopify. Only relevant for the FIRST pull —
  // if a Shopify list already exists, user should use the row's resync button.
  const handleShopifyPull = async () => {
    setPullingFromShopify(true);
    setError(null);
    try {
      const res = await fetch("/api/customer-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "shopify" }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "meta_tos_not_accepted") {
          // User clicked "I've accepted" but Meta says no. Refresh integrations
          // (the upload route already reverted the flag), refresh lists, and
          // re-open the modal with a clarifying error.
          await refetchIntegrations?.();
          await refreshLists();
          reopenTosModal(handleShopifyPull);
          return;
        }
        if (data.code === "shopify_scope_missing" || data.needsReauth) {
          throw new Error("Shopify is connected but missing permission to read customers. Reconnect in Integrations.");
        }
        if (data.code === "shopify_protected_data") {
          throw new Error("Shopify hasn't approved your app for Protected Customer Data. Upload a CSV instead.");
        }
        throw new Error(data.error || "Shopify pull failed");
      }
      await refreshLists();
    } catch (err) {
      setError(err.message || "Shopify pull failed");
    } finally {
      setPullingFromShopify(false);
    }
  };

  // CSV upload via a file picker at the section level. Re-uses the existing
  // POST /api/customer-lists endpoint; country defaults to the shop's Meta
  // ad account region (backend falls back to "US" if nothing is inferable).
  const handleCsvUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setMetaTosUrl(null);
    try {
      const text = await file.text();
      const customers = parseCSV(text);
      if (customers.length === 0) {
        throw new Error("No valid emails found. CSV needs an 'email' column.");
      }
      const res = await fetch("/api/customer-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "csv",
          name: file.name.replace(/\.csv$/i, ""),
          customers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "meta_tos_not_accepted") {
          // User clicked "I've accepted" but Meta says no. Server already
          // reverted the flag — re-open the modal with a clarifying error
          // and let them retry once they actually accept on Facebook.
          await refetchIntegrations?.();
          await refreshLists();
          setUploadOpen(false);
          reopenTosModal(() => handleCsvUpload(file));
          return;
        }
        throw new Error(data.error || "Upload failed");
      }
      await refreshLists();
      setUploadOpen(false);
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="mb-8">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-2.5">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-lg font-medium text-ink">Audiences</h2>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="text-[12px] font-medium text-ink hover:text-ink/80 transition-colors"
            >
              Learn more
            </button>
          </div>
          {/* Upload actions are hidden in three states:
              - Meta not connected       → "Connect Meta" banner owns the CTA
              - Meta connected, TOS required → "Accept Terms" banner owns the CTA
              - Otherwise                → buttons are shown as normal */}
          {metaConnected && !metaTosUrl && (
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Shopify is the primary path — it's the better data source
                  (auto-synced, LTV-enriched, always fresh). CSV is the fallback
                  alternative. Primary filled ink + leads the row. */}
              {shopifyConnected && !hasShopifyList && (
                <button
                  type="button"
                  onClick={() => requireTos(handleShopifyPull)}
                  disabled={pullingFromShopify}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[13px] font-medium hover:bg-ink/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pullingFromShopify ? (
                    <>
                      <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                      Pulling from Shopify…
                    </>
                  ) : (
                    <>
                      <ShoppingBagIcon className="w-3.5 h-3.5" />
                      Pull from Shopify
                    </>
                  )}
                </button>
              )}
              {!shopifyConnected && (
                <button
                  type="button"
                  onClick={() => onSwitchTab?.("integrations")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[13px] font-medium hover:bg-ink/90 transition-colors"
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  Connect Shopify
                </button>
              )}
              <button
                type="button"
                onClick={() => requireTos(() => setUploadOpen(true))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-ink/25 bg-transparent text-ink text-[13px] font-medium hover:bg-ink/5 hover:border-ink/40 transition-colors"
              >
                <ArrowUpTrayIcon className="w-3.5 h-3.5" />
                Upload CSV
              </button>
            </div>
          )}
        </div>
        <div className="text-sm text-slate space-y-2">
          <p>Add your customer data so Meta can find more buyers like them — and avoid wasting spend on people who already bought.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>100+ matches to enable</li>
            <li>1,000+ matches for stronger precision</li>
          </ul>
        </div>
      </div>

      {/* Subtle guidance when Shopify list already exists — point user to the
          per-row resync affordance instead of creating a duplicate. */}
      {shopifyConnected && hasShopifyList && (
        <p className="text-[11px] text-ink/50 -mt-2 mb-4">
          Already pulled from Shopify. Use the refresh button on your Shopify list to get the latest customers.
        </p>
      )}

      {/* Meta-not-connected banner — audiences live on Meta, so without the
          connection there's nothing meaningful to do here. */}
      {!metaConnected && (
        <ActionBanner
          icon={LinkIcon}
          title="Connect Meta before managing audiences"
          body="Meta is where Blot stores and matches your customer lists. Connect your ad account to continue."
          cta={{ label: "Connect Meta", onClick: () => onSwitchTab?.("integrations") }}
        />
      )}

      {/* Meta connected but Custom Audience Terms not yet accepted for this
          ad account. We learn this when Meta returns subcode 1870090 on an
          upload attempt — metaTosUrl gets populated with the account-specific
          acceptance URL. Buttons above are hidden while this state is active. */}
      {metaConnected && metaTosUrl && (
        <ActionBanner
          icon={ExclamationTriangleIcon}
          title="Accept Meta's Custom Audience Terms"
          body="One-time acceptance per ad account. After you accept on Meta's site, come back and retry the upload."
          cta={{ label: "Accept Terms on Meta", href: metaTosUrl, external: true }}
        />
      )}

      {error && (
        <div className="mb-4 px-3 py-2 rounded-md border border-amber-200/60 bg-amber-50/50 text-[12px] text-ink/80">
          {error}
        </div>
      )}

      {loading && (
        <div className="py-8 text-slate text-sm">Loading audiences…</div>
      )}

      {!loading && lists.length === 0 && (
        <div className="rounded-lg border border-slate/15 bg-paper p-6 text-center">
          <p className="text-[14px] text-ink/70">No saved audiences yet.</p>
          <p className="text-[12px] text-ink/50 mt-1">Upload a CSV or connect Shopify to get started.</p>
        </div>
      )}

      {!loading && lists.length > 0 && (
        <div className="space-y-2">
          {lists.map((list) => (
            <AudienceRow
              key={list.id}
              list={list}
              metaAdAccountId={metaAdAccountId}
              onResync={handleResync}
              onDelete={setListToDelete}
              resyncing={resyncingId === list.id}
              deleting={deletingId === list.id}
            />
          ))}
        </div>
      )}

      {/* Delete confirmation */}
      <Modal
        isOpen={!!listToDelete}
        onClose={() => deletingId ? null : setListToDelete(null)}
        title="Delete this list?"
        maxWidth="max-w-sm"
        showCloseButton={!deletingId}
      >
        {listToDelete && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-[13px] text-ink/75 leading-snug">
                <span className="font-medium text-ink">{listToDelete.name}</span> will be removed from Blot.
              </p>
              <p className="text-[12px] text-ink/55 leading-snug">
                {listToDelete.past_customers_audience_id
                  ? "The Meta audiences created from this list will remain in Meta Ads Manager — delete them there if you also want them gone from Meta."
                  : "This list hasn't been uploaded to Meta, so nothing else is affected."}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setListToDelete(null)}
                disabled={!!deletingId}
                className="px-3 py-1.5 text-[13px] text-ink/70 hover:text-ink transition-colors disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={!!deletingId}
                className="px-3 py-1.5 text-[13px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deletingId ? "Deleting…" : "Delete list"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Upload CSV */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => {
          if (uploading) return;
          setUploadOpen(false);
          setError(null);
          // Keep metaTosUrl persisted — the section-level banner surfaces the
          // accept-terms CTA even after the modal is closed, so the user can
          // resolve the gate without reopening the upload dialog.
        }}
        title="Upload customer list"
        maxWidth="max-w-lg"
        showCloseButton={!uploading}
      >
        <div className="space-y-3">
          {/* Example table — mirrors the intake ExampleModal so users see one
              consistent format reference regardless of where they upload from. */}
          <div className="rounded-md border border-slate/20 overflow-hidden">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="bg-slate/[0.04] border-b border-slate/20">
                  <th className="text-left font-medium text-ink px-3 py-2 border-r border-slate/15 w-[40%]">
                    email <span className="text-[10px] font-normal text-plum/80 ml-0.5">Required</span>
                  </th>
                  <th className="text-left font-medium text-ink px-3 py-2 border-r border-slate/15 w-[35%]">
                    phone <span className="text-[10px] font-normal text-slate/60 ml-0.5">Optional</span>
                  </th>
                  <th className="text-left font-medium text-ink px-3 py-2 w-[25%]">
                    ltv <span className="text-[10px] font-normal text-slate/60 ml-0.5">Optional</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  { email: "alice@example.com", phone: "555-123-4567", ltv: "245.00" },
                  { email: "bob@example.com", phone: "", ltv: "89.50" },
                  { email: "carol@example.com", phone: "555-987-6543", ltv: "520.00" },
                ].map((r, i) => (
                  <tr key={i} className={i > 0 ? "border-t border-slate/15" : ""}>
                    <td className="px-3 py-2 font-mono text-ink/80 border-r border-slate/15">{r.email}</td>
                    <td className="px-3 py-2 font-mono text-ink/80 border-r border-slate/15">
                      {r.phone || <span className="text-slate/40">—</span>}
                    </td>
                    <td className="px-3 py-2 font-mono text-ink/80">
                      {r.ltv || <span className="text-slate/40">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[12px] text-ink/70 leading-snug px-0.5">
            Add <span className="font-medium text-ink">ltv</span> to unlock a value-based lookalike — Blot finds people like your top spenders instead of your average customer.
          </p>

          <p className="text-[11px] text-ink/55 leading-snug px-0.5">
            One row per customer · USD · plain numbers (<span className="font-mono">1245.50</span>, not <span className="font-mono">$1,245</span>)
          </p>

          {/* TOS prompt shown when Meta rejected the upload because the Value-
              Based / Custom Audience terms haven't been accepted for this ad
              account. One-time per account; link opens Meta in a new tab. */}
          {metaTosUrl && (
            <div className="rounded-md border border-plum/25 bg-plum/[0.03] p-3 space-y-2">
              <p className="text-[12px] text-ink/75 leading-snug">
                Meta needs you to accept the Custom Audience Terms for your ad account before Blot can upload this list. One-time acceptance.
              </p>
              <a
                href={metaTosUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[12px] font-medium hover:bg-ink/90 transition-colors"
              >
                Accept Terms on Meta
              </a>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-amber-200/60 bg-amber-50/50 px-3 py-2 text-[12px] text-ink/80">
              {error}
            </div>
          )}

          {/* File picker — becomes "Retry upload" after a TOS failure */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full px-4 py-5 rounded-lg border border-dashed border-slate/30 hover:border-ink/50 hover:bg-ink/[0.03] transition-colors text-[13px] text-ink/70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {uploading ? (
              <>
                <ArrowPathIcon className="w-4 h-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <ArrowUpTrayIcon className="w-4 h-4" />
                {metaTosUrl ? "Retry upload after accepting Terms" : "Click to select a .csv file"}
              </>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => handleCsvUpload(e.target.files?.[0])}
          />
        </div>
      </Modal>

      {/* Help — plain-English explainer for first-time users who haven't
          used Meta advertising before. Kept short on purpose; this is an
          orientation tool, not a tutorial. */}
      <Modal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="About audiences"
        maxWidth="max-w-lg"
        showCloseButton
      >
        <div className="space-y-4 text-[13px] text-ink/75 leading-relaxed">
          <p>
            Blot turns your customer list into up to three audiences on Meta. Each has a different job.
          </p>

          <div className="space-y-3">
            <HelpItem
              title="Customer list"
              body="Your uploaded customers. Excludes them from acquisition ads and powers retention campaigns."
            />
            <HelpItem
              title="Lookalike audience"
              body="Meta finds new people who behave like your customers. Powers acquisition — how your ads find fresh buyers."
            />
            <HelpItem
              title="Value-based lookalike"
              body="A stronger lookalike that weights your top spenders. Unlocked when your list includes lifetime-value (LTV) data."
            />
          </div>

          <p className="text-[12px] text-ink/60 leading-snug">
            <span className="font-medium text-ink/75">Matching:</span> Meta tries to match your emails to Facebook accounts — typically 40–60% of uploads. Usually finishes in a few minutes.
          </p>
        </div>
      </Modal>

      <MetaCustomAudienceTosModal
        open={tosModalOpen}
        onClose={() => { setTosModalOpen(false); setTosModalError(null); setPendingAfterTos(null); }}
        adAccountId={metaAdAccountId}
        onAccepted={handleTosAccepted}
        errorMessage={tosModalError}
      />
    </div>
  );
}

function HelpItem({ title, body }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink">{title}</p>
      <p className="text-[12px] text-ink/65 leading-snug mt-0.5">{body}</p>
    </div>
  );
}

function AudienceRow({ list, metaAdAccountId, onResync, onDelete, resyncing, deleting }) {
  const [expanded, setExpanded] = useState(false);
  const isShopify = list.source === "shopify";
  const Icon = isShopify ? ShoppingBagIcon : ArrowUpTrayIcon;
  const lastSynced = isShopify ? formatLastSynced(list.shopify_last_synced_at) : null;
  const status = computeStatusSummary(list);
  const built = getBuiltAudiences(list);

  // Deep-link to Meta Ads Manager's Audiences view, scoped to this ad account
  // and preselecting the Past Customers audience (the anchor object for the
  // list). User sees their audience in Meta's native UI.
  const metaAudienceUrl =
    metaAdAccountId && list.past_customers_audience_id
      ? `https://business.facebook.com/adsmanager/audiences?act=${metaAdAccountId}&selected_audience_ids=%5B%22${list.past_customers_audience_id}%22%5D`
      : null;

  return (
    <div
      className={`rounded-lg border border-slate/15 bg-paper transition-all
        ${deleting || resyncing ? "opacity-60" : "hover:border-slate/25"}`}
    >
      {/* Header row — click to expand. Actions are positioned outside the
          clickable area so they don't trigger expand. */}
      <div className="flex items-start gap-3 p-3.5">
        <Icon className="w-4 h-4 text-slate/60 mt-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          disabled={deleting || resyncing}
          className="flex-1 min-w-0 text-left disabled:cursor-not-allowed"
        >
          <p className="text-[13px] font-medium text-ink truncate">{list.name}</p>
          <p className="text-[11px] text-ink/55 mt-0.5 truncate">
            {list.row_count ? `${list.row_count.toLocaleString()} customers` : "—"}
            {lastSynced ? ` · ${lastSynced}` : ""}
          </p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <StatusDot tone={status.tone} />
            <p className="text-[12px] text-ink/75 leading-snug">{status.headline}</p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {metaAudienceUrl && (
            <a
              href={metaAudienceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View on Meta"
              title="View on Meta"
              className="p-1.5 rounded-md text-slate/50 hover:text-ink hover:bg-ink/5 transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <ArrowTopRightOnSquareIcon className="w-4 h-4" />
            </a>
          )}
          {isShopify && list.past_customers_audience_id && (
            <button
              type="button"
              onClick={() => onResync(list.id)}
              disabled={resyncing || deleting}
              aria-label="Resync from Shopify"
              title="Resync from Shopify"
              className="p-1.5 rounded-md text-slate/50 hover:text-ink hover:bg-ink/5 transition-colors disabled:cursor-not-allowed"
            >
              <ArrowPathIcon className={`w-4 h-4 ${resyncing ? "animate-spin" : ""}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(list)}
            disabled={deleting || resyncing}
            aria-label="Delete audience"
            className="p-1.5 rounded-md text-slate/50 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:cursor-not-allowed"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            disabled={deleting || resyncing}
            aria-label={expanded ? "Hide details" : "Show details"}
            className="p-1.5 rounded-md text-slate/50 hover:text-ink/70 transition-colors disabled:cursor-not-allowed"
          >
            <ChevronDownIcon className={`w-4 h-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* Expandable detail — only what was actually built + any suggestions. */}
      {expanded && (
        <div className="px-3.5 pb-3.5 pt-0">
          <div className="pl-7 border-t border-slate/10 pt-3 space-y-3">
            {built.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50">
                  Built on Meta
                </p>
                <ul className="space-y-1">
                  {built.map((b) => (
                    <li key={b.label} className="flex items-center gap-2 text-[12px] text-ink/75">
                      <span className="w-1 h-1 rounded-full bg-plum shrink-0" />
                      <span className="min-w-0">
                        {b.label}
                        <span className="text-ink/45"> · {b.purpose}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-[12px] text-ink/45">Nothing on Meta yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Plain-language status summary. Headlines kept short — just the state.
 * Lookalike type and other detail live in the expanded dropdown.
 *   tone: 'ready' | 'building' | 'pending' | 'warn'
 *   headline: one short summary shown next to a state dot
 */
function computeStatusSummary(list) {
  if (list.status === "failed") return { tone: "warn", headline: "Upload failed" };
  if (list.status === "pending_meta") return { tone: "pending", headline: "Not uploaded yet" };
  if (list.status === "uploading") return { tone: "building", headline: "Uploading…" };
  return { tone: "ready", headline: "Ready" };
}

/**
 * What Meta actually built from this list. Only includes audiences that exist
 * — no placeholders, no "pending" rows. Callers show an empty state when this
 * returns [] (e.g. before the first successful Meta upload).
 */
function getBuiltAudiences(list) {
  const items = [];
  if (list.past_customers_audience_id) {
    items.push({ label: "Customer list", purpose: "excludes existing" });
  }
  if (list.value_based_audience_id) {
    items.push({ label: "Value-based seed", purpose: "weights top spenders" });
  }
  if (list.lookalike_audience_id) {
    const countries = list.lookalike_countries?.length ? ` (${list.lookalike_countries.join(", ")})` : "";
    items.push({ label: `1% Lookalike${countries}`, purpose: "finds similar buyers" });
  }
  return items;
}

function StatusDot({ tone }) {
  const cls = {
    ready:    "bg-plum",
    building: "bg-plum/50",
    pending:  "border border-plum/40 bg-transparent",
    warn:     "bg-amber-500",
  }[tone] || "bg-slate/30";
  return <span className={`inline-block w-2 h-2 rounded-full ${cls}`} />;
}

/**
 * On-brand action banner — used for "Connect Meta" and "Accept Terms"
 * states. Plum-bordered card with an icon, title, body, and a single
 * filled plum CTA button. External links open in a new tab; internal
 * links navigate in the same tab.
 */
function ActionBanner({ icon: Icon, title, body, cta }) {
  const isExternal = !!cta.external;
  const buttonClass =
    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[12px] font-medium hover:bg-ink/90 transition-colors mt-1";

  return (
    <div className="mb-4 flex items-start gap-3 px-3.5 py-3 rounded-lg border border-plum/25 bg-plum/[0.03]">
      <Icon className="w-4 h-4 text-plum/80 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-[13px] font-medium text-ink leading-snug">{title}</p>
        {body && <p className="text-[12px] text-ink/65 leading-snug">{body}</p>}
        {isExternal ? (
          <a
            href={cta.href}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass}
          >
            {cta.label}
            <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
          </a>
        ) : cta.onClick ? (
          <button type="button" onClick={cta.onClick} className={buttonClass}>
            {cta.label}
          </button>
        ) : (
          <a href={cta.href} className={buttonClass}>
            {cta.label}
          </a>
        )}
      </div>
    </div>
  );
}


function formatLastSynced(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const diffDays = Math.floor((Date.now() - then) / (1000 * 60 * 60 * 24));
  if (diffDays < 1) return "synced today";
  if (diffDays === 1) return "synced yesterday";
  if (diffDays < 7) return `synced ${diffDays}d ago`;
  if (diffDays < 30) return `synced ${Math.floor(diffDays / 7)}w ago`;
  return `synced ${Math.floor(diffDays / 30)}mo ago`;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].toLowerCase().split(",").map((h) => h.trim());
  const emailIdx = headers.findIndex((h) => h === "email" || h === "e-mail");
  const phoneIdx = headers.findIndex((h) => h === "phone" || h === "telephone" || h === "mobile");
  const ltvIdx = headers.findIndex((h) =>
    h === "ltv" || h === "lifetime_value" || h === "lifetime value" ||
    h === "total_spent" || h === "total spent" || h === "value"
  );
  if (emailIdx < 0) return [];
  return lines.slice(1).map((line) => {
    const cols = line.split(",").map((c) => c.trim());
    const row = { email: cols[emailIdx] || "", phone: phoneIdx >= 0 ? cols[phoneIdx] : "" };
    if (ltvIdx >= 0) {
      const cleaned = String(cols[ltvIdx] || "").replace(/[^0-9.\-]/g, "");
      const num = Number(cleaned);
      if (Number.isFinite(num)) row.ltv_cents = Math.round(num * 100);
    }
    return row;
  }).filter((r) => r.email);
}
