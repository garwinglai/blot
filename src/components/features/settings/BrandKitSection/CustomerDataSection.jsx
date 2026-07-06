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
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import Modal from "@/components/ui/Modal/Modal";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { useCampaignDefaults } from "@/hooks/settings";
import { classifyAudienceState } from "@/lib/audiences/state";
import MetaCustomAudienceTosModal from "./MetaCustomAudienceTosModal";

/**
 * Brand Kit → Customers
 *
 * The user's first-party customer data — saved lists and the Meta audiences
 * derived from them (past customers, lookalikes, value-based lookalikes). These
 * are assets Blot reaches for when a strategy calls for retargeting, a lookalike
 * seed, or an exclusion; not a single "default audience" you set and forget.
 * Adds over the intake picker:
 *   - Full-list view (not just "top 3")
 *   - Per-audience status chips (standard / value-based / lookalike)
 *   - Resync (Shopify only) + Upload new + Delete
 *   - Last-synced display
 *
 * The per-list "default" marker still records which list the intake picker
 * pre-selects (harmless convenience), so that mechanic is preserved.
 */
export default function CustomerDataSection({ onSwitchTab }) {
  // Lists come from the shared SWR cache so the intake audience picker stays
  // in sync — adding / deleting / resyncing here mutates the cache and the
  // intake picker re-renders without a manual reload.
  const { lists, loading, refresh: refreshLists } = useCustomerLists(true);
  const { audience: defaultAudience, setSection: setDefaultSection } = useCampaignDefaults();
  const [error, setError] = useState(null);
  const [resyncingId, setResyncingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [savingDefault, setSavingDefault] = useState(false);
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

  // Saved default lives on business_profiles.campaign_defaults.audience as
  // { customer_list_id, behavior: "use_default" }. Clicking a row stages a
  // selection; the user commits it via the "Set default" button.
  const savedId = defaultAudience?.customer_list_id || null;
  const hasDefault = !!savedId;
  const [selectedId, setSelectedId] = useState(savedId);

  // Re-sync the staged selection when the saved default changes (initial load,
  // successful save, clear, or out-of-band update).
  useEffect(() => {
    setSelectedId(savedId);
  }, [savedId]);

  const handleSelect = (listId) => {
    if (!listId || savingDefault) return;
    setSelectedId(listId);
  };

  const handleSetDefault = async () => {
    if (!selectedId || savingDefault || selectedId === savedId) return;
    setSavingDefault(true);
    setError(null);
    try {
      await setDefaultSection("audience", {
        customer_list_id: selectedId,
        behavior: "use_default",
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
    } catch (err) {
      setError(err.message || "Couldn't save default");
    } finally {
      setSavingDefault(false);
    }
  };

  const handleClearDefault = async () => {
    setSavingDefault(true);
    setError(null);
    try {
      await setDefaultSection("audience", null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
    } catch (err) {
      setError(err.message || "Couldn't clear default");
    } finally {
      setSavingDefault(false);
    }
  };

  const handleResync = async (id) => {
    setResyncingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/customer-lists/${id}/resync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Resync failed");
      await refreshLists();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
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
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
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
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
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
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="mb-4">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-2.5">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-lg font-medium text-ink">Your customers</h2>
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors"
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

      {/* Meta-not-connected — audiences live on Meta, so without the
          connection there's nothing meaningful to do here. Single-row banner. */}
      {!metaConnected && (
        <div className="mb-4 flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-plum/25 bg-plum/[0.03]">
          <div className="flex items-center gap-2 min-w-0">
            <LinkIcon className="w-4 h-4 text-plum/80 shrink-0" />
            <p className="text-[13px] text-ink/80 leading-snug truncate">
              Connect Meta to manage audiences.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab?.("integrations")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-cream text-[12px] font-medium hover:bg-coal/90 transition-colors shrink-0"
          >
            Connect Meta
          </button>
        </div>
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
        <div className="mb-4 px-3 py-2 rounded-md border border-apricot/20 bg-apricot/10 text-[12px] text-ink/80">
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
        <>
          <div className="space-y-0.5">
            {lists.map((list) => {
              const state = classifyAudienceState(list);
              const selectable = state === "ready";
              return (
                <AudienceRow
                  key={list.id}
                  list={list}
                  state={state}
                  selectable={selectable}
                  isDefault={savedId === list.id}
                  isSelected={selectedId === list.id}
                  onSelect={handleSelect}
                  metaAdAccountId={metaAdAccountId}
                  onResync={handleResync}
                  onDelete={setListToDelete}
                  resyncing={resyncingId === list.id}
                  deleting={deletingId === list.id}
                  disabled={savingDefault}
                />
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            {hasDefault && (
              <button
                type="button"
                onClick={handleClearDefault}
                disabled={savingDefault}
                className="px-3 py-1.5 text-[13px] text-ink/55 hover:text-ink transition-colors disabled:cursor-not-allowed"
              >
                Clear default
              </button>
            )}
            <button
              type="button"
              onClick={handleSetDefault}
              disabled={savingDefault || !selectedId || selectedId === savedId}
              className="inline-flex items-center px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              {savingDefault ? "Saving…" : "Set default"}
            </button>
          </div>
        </>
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
                className="px-3 py-1.5 text-[13px] font-medium text-cream bg-rose-600 hover:bg-rose-700 rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-60"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-cream text-[12px] font-medium hover:bg-coal/90 transition-colors"
              >
                Accept Terms on Meta
              </a>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-apricot/20 bg-apricot/10 px-3 py-2 text-[12px] text-ink/80">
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

function AudienceRow({
  list,
  state,
  selectable,
  isDefault,
  isSelected,
  onSelect,
  metaAdAccountId,
  onResync,
  onDelete,
  resyncing,
  deleting,
  disabled,
}) {
  const isShopify = list.source === "shopify";
  const Icon = isShopify ? ShoppingBagIcon : ArrowUpTrayIcon;
  const lastSynced = isShopify ? formatLastSynced(list.shopify_last_synced_at) : null;
  const built = getBuiltAudiences(list);
  // Mirror the intake gate: only `ready` audiences are saveable as default.
  // If Meta later flips a matching/too_small/failed audience to dead, a saved
  // default would silently seed a broken id into every future plan.
  const stateBadge = renderStateBadge(state);
  const rowTooltip = !selectable
    ? notSelectableTooltip(state)
    : isDefault && isSelected
      ? "Saved default"
      : isSelected
        ? "Selected — press Set default to save"
        : "Click to select";
  const rowDisabled = disabled || resyncing || deleting || !selectable;

  // Deep-link to Meta Ads Manager's Audiences view, scoped to this ad account
  // and preselecting the Past Customers audience (the anchor object for the
  // list). User sees their audience in Meta's native UI.
  const metaAudienceUrl =
    metaAdAccountId && list.past_customers_audience_id
      ? `https://business.facebook.com/adsmanager/audiences?act=${metaAdAccountId}&selected_audience_ids=%5B%22${list.past_customers_audience_id}%22%5D`
      : null;

  return (
    <div className={resyncing || deleting ? "opacity-60" : ""}>
      <div
        className={`flex items-center gap-3 px-2.5 py-2.5 rounded-md transition-colors
          ${isSelected ? "bg-ink/5" : !rowDisabled ? "hover:bg-slate/5" : ""}`}
      >
        {/* Whole row is the click target — clicking stages the selection. */}
        <button
          type="button"
          onClick={() => onSelect(list.id)}
          disabled={rowDisabled}
          title={rowTooltip}
          className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:cursor-not-allowed"
        >
          <Icon className="w-4 h-4 text-slate/60 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium text-ink truncate">{list.name}</p>
            <p className="text-[11px] text-ink/55 mt-0.5 truncate">
              {list.row_count ? `${list.row_count.toLocaleString()} customers` : "—"}
              {lastSynced ? ` · ${lastSynced}` : ""}
            </p>
          </div>
          {isDefault ? (
            <span className="inline-flex items-center gap-1 text-[10px] rounded-full px-1.5 py-0.5 shrink-0 text-ink bg-ink/10 border border-ink/15">
              <CheckCircleIcon className="w-2.5 h-2.5" /> Default
            </span>
          ) : (
            stateBadge
          )}
        </button>

        {/* Delete is the only always-available row action — non-selectable
            audiences (failed, too_small) need to be removable without expand. */}
        <button
          type="button"
          onClick={() => onDelete(list)}
          disabled={deleting || resyncing}
          aria-label="Delete audience"
          className="p-1.5 rounded-md text-slate/50 hover:text-rose-600 hover:bg-rose-500/10 transition-colors disabled:cursor-not-allowed shrink-0"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Expand the focused audience (selected, which defaults to the saved
          default) to show what Meta built + secondary actions. */}
      {isSelected && (
        <div className="pl-7 pr-2 pb-3 pt-2 space-y-3">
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

          {(metaAudienceUrl || (isShopify && list.past_customers_audience_id)) && (
            <div className="flex items-center gap-4 text-[12px]">
              {metaAudienceUrl && (
                <a
                  href={metaAudienceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-ink/60 hover:text-ink transition-colors"
                >
                  <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
                  View on Meta
                </a>
              )}
              {isShopify && list.past_customers_audience_id && (
                <button
                  type="button"
                  onClick={() => onResync(list.id)}
                  disabled={resyncing || deleting}
                  className="inline-flex items-center gap-1 text-ink/60 hover:text-ink transition-colors disabled:cursor-not-allowed"
                >
                  <ArrowPathIcon className={`w-3.5 h-3.5 ${resyncing ? "animate-spin" : ""}`} />
                  {resyncing ? "Resyncing…" : "Resync from Shopify"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function renderStateBadge(state) {
  const base = "inline-flex items-center gap-1 text-[10px] rounded-full px-1.5 py-0.5 shrink-0";
  if (state === "ready") {
    return (
      <span className={`${base} text-sage bg-sage/10 border border-sage/30`}>
        <CheckCircleIcon className="w-2.5 h-2.5" /> Ready
      </span>
    );
  }
  if (state === "matching") return <span className={`${base} text-slate/60 bg-slate/10`}>Matching…</span>;
  if (state === "too_small") return <span className={`${base} text-apricot bg-apricot/10 border border-apricot/30`}>Too small</span>;
  if (state === "tos_pending") return <span className={`${base} text-apricot bg-apricot/10 border border-apricot/30`}>Paused</span>;
  if (state === "failed") return <span className={`${base} text-red-600 bg-red-500/10 border border-red-500/20`}>Failed</span>;
  return null;
}

function notSelectableTooltip(state) {
  if (state === "matching") return "Available once Meta finishes matching this audience.";
  if (state === "too_small") return "Meta classified this audience as not deliverable. Upload a bigger list to use it.";
  if (state === "tos_pending") return "Accept Meta's Custom Audience Terms to enable this audience.";
  if (state === "failed") return "Upload failed — try resyncing in the audiences panel.";
  return undefined;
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

/**
 * On-brand action banner — used for "Connect Meta" and "Accept Terms"
 * states. Plum-bordered card with an icon, title, body, and a single
 * filled plum CTA button. External links open in a new tab; internal
 * links navigate in the same tab.
 */
function ActionBanner({ icon: Icon, title, body, cta }) {
  const isExternal = !!cta.external;
  const buttonClass =
    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-cream text-[12px] font-medium hover:bg-coal/90 transition-colors mt-1";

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
