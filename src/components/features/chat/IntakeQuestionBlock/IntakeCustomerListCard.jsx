"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ShoppingBagIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import Modal from "@/components/ui/Modal/Modal";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import IntakeFooter from "./IntakeFooter";

const VIABILITY_LABELS = {
  skip: "Too few matches for a lookalike audience",
  marginal: "Marginal match count, lookalike may underperform",
  useful: "Strong match count for lookalike targeting",
  strong: "Excellent match count for lookalike targeting",
  processing: "Meta is still matching your list",
  estimated: "Blot will confirm with Meta when you launch",
};

/**
 * Step: Customer list upload. Flow:
 *   1. idle — user picks Shopify / CSV or reuses a saved list
 *   2. uploading — list hashed + saved via /api/customer-lists
 *   3. If Meta is connected AND Custom Audience TOS accepted: auto-match
 *      with Meta, poll for match count, transition to done with real data.
 *   4. Otherwise: route to meta_prompt where the user picks between
 *      connecting / accepting TOS (best) or using a Blot-estimated match
 *      count (~40% of list size, reconciled with Meta at push time).
 *   5. done — list is ready to continue with.
 */
export default function IntakeCustomerListCard({
  previousData, geo, onSelect, onSkip, onPrev, onChatAbout, disabled,
}) {
  const { integrations, refetch: refetchIntegrations } = useIntegrations();
  const { openPanel } = useWorkspace();
  const shopifyIntegration = integrations?.find((i) => i.platform === "shopify");
  const shopifyConnected = !!shopifyIntegration;
  const shopDomain = shopifyIntegration?.metadata?.shop_domain || "";
  const metaConnected = integrations?.some((i) =>
    i.platform === "meta" && i.is_active && i.ad_account_id
  );

  // phase:
  //   idle — show source options or existing lists
  //   uploading — hashing + POSTing to /api/customer-lists
  //   meta_prompt — list saved, user decides: connect Meta or use estimation
  //   done — list finalized. Meta match count resolves async in the
  //          background and is reconciled at plan-push time; we don't block
  //          the intake step on it.
  const [phase, setPhase] = useState(previousData?.listId ? "done" : "idle");
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(previousData || null);
  const [error, setError] = useState(null);
  const [needsShopifyReauth, setNeedsShopifyReauth] = useState(false);
  const [shopifyProtectedBlock, setShopifyProtectedBlock] = useState(false);
  const [metaTosUrl, setMetaTosUrl] = useState(null);
  const [exampleOpen, setExampleOpen] = useState(false);
  const [existingLists, setExistingLists] = useState([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [listToDelete, setListToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // Which list is currently being resynced from Shopify, keyed by list id.
  const [resyncingListId, setResyncingListId] = useState(null);
  // The list the user just saved (or picked) whose Meta status is unresolved.
  // Drives the meta_prompt screen.
  const [pendingList, setPendingList] = useState(null);
  // Which meta_prompt variant to render: "connect" (Meta not connected),
  // "tos" (connected but Custom Audience TOS not accepted), or "retry"
  // (connected, TOS unknown — let the user try the upload).
  const [metaPromptKind, setMetaPromptKind] = useState(null);
  const inputRef = useRef(null);

  // Load existing lists so the user can reuse one without re-uploading.
  const loadLists = useCallback(async () => {
    setLoadingLists(true);
    try {
      const res = await fetch("/api/customer-lists");
      if (res.ok) {
        const data = await res.json();
        setExistingLists(data.lists || []);
      }
    } catch (err) {
      console.warn("[CustomerList] failed to load existing lists:", err.message);
    } finally {
      setLoadingLists(false);
    }
  }, []);

  useEffect(() => { loadLists(); }, [loadLists]);

  // If the user connects Meta while sitting on the meta_prompt screen
  // (e.g. they hit "Connect Meta" and completed the OAuth in the settings
  // panel), auto-upgrade the prompt from "connect" to "retry" so the CTA
  // switches to "Upload to Meta" without them having to click anything else.
  useEffect(() => {
    if (phase === "meta_prompt" && metaPromptKind === "connect" && metaConnected) {
      setMetaPromptKind("retry");
    }
  }, [metaConnected, phase, metaPromptKind]);

  // Ref used by the tos-variant auto-retry effect defined further below,
  // near retryMetaUpload. Declared here so it survives re-renders.
  const tosAutoRetryFiredRef = useRef(false);

  const parseCSV = useCallback((text) => {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].toLowerCase().split(",").map((h) => h.trim());
    const emailIdx = headers.findIndex((h) => h === "email" || h === "e-mail");
    const phoneIdx = headers.findIndex((h) => h === "phone" || h === "telephone" || h === "mobile");
    // LTV column — accept common aliases. Plain number only; caller drops
    // zero / negative / non-numeric values.
    const ltvIdx = headers.findIndex((h) =>
      h === "ltv" || h === "lifetime_value" || h === "lifetime value" ||
      h === "total_spent" || h === "total spent" || h === "value"
    );
    if (emailIdx < 0) return [];
    return lines.slice(1).map((line) => {
      const cols = line.split(",").map((c) => c.trim());
      const row = {
        email: cols[emailIdx] || "",
        phone: phoneIdx >= 0 ? cols[phoneIdx] : "",
      };
      if (ltvIdx >= 0) {
        // Accept "245", "245.00", "$245", "245.5" — strip currency sigils,
        // convert to cents. Always forward numeric values (including 0 and
        // negatives) so the backend can count them for logging. The backend
        // drops non-positive values from the value signal. Non-numeric text
        // omits ltv_cents entirely (= "no value provided for this row").
        const raw = cols[ltvIdx] || "";
        const cleaned = raw.replace(/[^0-9.\-]/g, "");
        const num = Number(cleaned);
        if (Number.isFinite(num)) {
          row.ltv_cents = Math.round(num * 100);
        }
      }
      return row;
    }).filter((r) => r.email);
  }, []);

  const reset = () => {
    setFile(null);
    setError(null);
    setNeedsShopifyReauth(false);
    setMetaTosUrl(null);
    setResult(null);
    setPendingList(null);
    setMetaPromptKind(null);
    setPhase("idle");
  };

  // Poll Meta for match count once a list is uploaded. Surfaces the viability
  // tier as soon as Meta finishes matching (usually <30s).
  const pollMatchCount = useCallback(async (listId) => {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      try {
        const res = await fetch("/api/customer-lists");
        if (!res.ok) continue;
        const data = await res.json();
        const found = (data.lists || []).find((l) => l.id === listId);
        if (found?.meta_match_count != null) return found;
      } catch { /* retry */ }
    }
    return null;
  }, []);

  const finalizeList = useCallback((listRow) => {
    const label = `${listRow.row_count?.toLocaleString() || "?"} customers`;
    setResult({
      listId: listRow.id,
      status: listRow.status,
      source: listRow.source,
      name: listRow.name,
      rowCount: listRow.row_count,
      audienceId: listRow.meta_audience_id || null,
      matchCount: listRow.meta_match_count != null ? listRow.meta_match_count : null,
      viability: listRow.meta_viability || null,
      label,
      // Phase 3 derived audience IDs — consumed by Phase 4 plan drafting so
      // the plan can reference the correct Meta audience objects. Fields
      // match customer_lists DB columns (snake_case).
      past_customers_audience_id: listRow.past_customers_audience_id || listRow.meta_audience_id || null,
      value_based_audience_id: listRow.value_based_audience_id || null,
      lookalike_audience_id: listRow.lookalike_audience_id || null,
      lookalike_source: listRow.lookalike_source || null,
      lookalike_countries: listRow.lookalike_countries || [],
    });
    setPhase("done");
  }, []);

  const createListFromCsv = useCallback(async (selectedFile) => {
    setPhase("uploading");
    setError(null);
    setNeedsShopifyReauth(false);
    setMetaTosUrl(null);
    try {
      const text = await selectedFile.text();
      const customers = parseCSV(text);
      if (customers.length === 0) {
        setError("No valid emails found. Your CSV needs an \"email\" column header.");
        setPhase("idle");
        return;
      }
      const res = await fetch("/api/customer-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "csv",
          name: selectedFile.name.replace(/\.csv$/i, ""),
          customers,
          geo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "meta_tos_not_accepted") {
          setMetaTosUrl(data.tosUrl);
          setPendingList({
            id: data.listId,
            source: "csv",
            name: selectedFile.name.replace(/\.csv$/i, ""),
            row_count: customers.length,
          });
          setMetaPromptKind("tos");
          setPhase("meta_prompt");
          await loadLists();
          return;
        }
        throw new Error(data.error || "Upload failed");
      }

      // Meta not connected — saved as pending. Ask user how to proceed.
      if (data.status === "pending_meta") {
        setPendingList({
          id: data.listId, source: "csv", name: data.name, row_count: data.rowCount,
        });
        setMetaPromptKind("connect");
        setPhase("meta_prompt");
        await loadLists();
        return;
      }

      // Meta connected + TOS accepted — audience created, users received.
      // Finalize immediately: Meta's match is async (1-15 min typical) and
      // doesn't gate any intake decision. The real match count is fetched
      // at plan-push time, where it actually matters for audience structure.
      finalizeList({
        id: data.listId, source: "csv", name: data.name,
        row_count: data.rowCount, status: "uploaded",
        meta_audience_id: data.audienceId,
        meta_viability: "processing",
      });
      await loadLists();
    } catch (err) {
      console.error("[CustomerList] CSV upload failed:", err);
      setError(err.message || "Upload failed");
      setPhase("idle");
    }
  }, [parseCSV, finalizeList, loadLists, geo]);

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    createListFromCsv(f);
  };

  const createListFromShopify = useCallback(async () => {
    setPhase("uploading");
    setError(null);
    setNeedsShopifyReauth(false);
    setMetaTosUrl(null);
    try {
      const res = await fetch("/api/customer-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "shopify", geo }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "shopify_scope_missing" || data.needsReauth) {
          setNeedsShopifyReauth(true);
          setError("Shopify is connected but missing permission to read customers.");
          setPhase("idle");
          return;
        }
        if (data.code === "shopify_protected_data") {
          setShopifyProtectedBlock(true);
          setError(data.error);
          setPhase("idle");
          return;
        }
        if (data.code === "meta_tos_not_accepted") {
          setMetaTosUrl(data.tosUrl);
          setPendingList({
            id: data.listId,
            source: "shopify",
            name: data.name || "Shopify customers",
            row_count: data.rowCount || null,
          });
          setMetaPromptKind("tos");
          setPhase("meta_prompt");
          await loadLists();
          return;
        }
        throw new Error(data.error || "Shopify sync failed");
      }

      if (data.status === "pending_meta") {
        setPendingList({
          id: data.listId, source: "shopify", name: data.name, row_count: data.rowCount,
        });
        setMetaPromptKind("connect");
        setPhase("meta_prompt");
        await loadLists();
        return;
      }

      // Meta connected + TOS accepted — finalize immediately. Match count
      // resolves async on Meta's side and is fetched at plan-push time.
      finalizeList({
        id: data.listId, source: "shopify", name: data.name,
        row_count: data.rowCount, status: "uploaded",
        meta_audience_id: data.audienceId,
        meta_viability: "processing",
      });
      await loadLists();
    } catch (err) {
      console.error("[CustomerList] Shopify sync failed:", err);
      setError(err.message || "Shopify sync failed");
      setPhase("idle");
    }
  }, [finalizeList, loadLists, geo]);

  /**
   * Push a saved (pending_meta) list to Meta. Called from meta_prompt when
   * Meta is connected — either to confirm TOS acceptance (known blocker) or
   * as a first attempt ("retry" variant).
   */
  const retryMetaUpload = useCallback(async () => {
    if (!pendingList?.id) return;
    setPhase("uploading");
    setError(null);
    setMetaTosUrl(null);
    try {
      const res = await fetch(`/api/customer-lists/${pendingList.id}/push-to-meta`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geo }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "meta_tos_not_accepted") {
          setMetaTosUrl(data.tosUrl);
          setMetaPromptKind("tos");
          setPhase("meta_prompt");
          return;
        }
        throw new Error(data.error || "Failed to push list to Meta");
      }
      // Upload accepted by Meta. Finalize immediately — match count is async
      // and resolves on Meta's side over the next few minutes. Fetched at
      // plan-push time, not during intake.
      finalizeList({
        id: data.listId,
        source: pendingList.source,
        name: pendingList.name,
        row_count: data.rowCount ?? pendingList.row_count,
        status: "uploaded",
        meta_audience_id: data.audienceId,
        meta_viability: "processing",
      });
      await loadLists();
    } catch (err) {
      console.error("[CustomerList] retry to Meta failed:", err);
      setError(err.message || "Failed to upload to Meta");
      setPhase("meta_prompt");
    }
  }, [pendingList, finalizeList, loadLists, geo]);

  // tos variant has no explicit "I accepted" button (Meta gives us no API
  // signal for TOS acceptance). Instead, when the user returns to the tab
  // after visiting Meta's TOS page, silently retry the upload. If TOS is now
  // accepted, the upload succeeds and we transition to done. If not, the
  // backend re-returns meta_tos_not_accepted and we stay on the prompt.
  // The ref guards against firing more than once per visit to the variant.
  useEffect(() => {
    if (phase !== "meta_prompt" || metaPromptKind !== "tos") {
      tosAutoRetryFiredRef.current = false;
      return;
    }
    const onFocus = () => {
      if (tosAutoRetryFiredRef.current) return;
      tosAutoRetryFiredRef.current = true;
      retryMetaUpload();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [phase, metaPromptKind, retryMetaUpload]);

  /**
   * User chose to use an estimated match count instead of waiting on Meta.
   * Blot assumes a conservative 40% Meta match rate for hashed customer
   * uploads (industry average is 40-60%). The plan will treat this audience
   * as "provisional" and reconcile with the real number at Meta push time.
   */
  const useEstimation = useCallback(() => {
    if (!pendingList) return;
    const rowCount = pendingList.row_count || 0;
    const estimatedMatch = Math.floor(rowCount * 0.4);
    finalizeList({
      id: pendingList.id,
      source: pendingList.source,
      name: pendingList.name,
      row_count: rowCount,
      status: "pending_meta",
      meta_audience_id: null,
      meta_match_count: estimatedMatch,
      meta_viability: "estimated",
    });
    setPendingList(null);
    setMetaPromptKind(null);
  }, [pendingList, finalizeList]);

  /**
   * Refresh a saved Shopify list — re-pulls customers from Shopify and
   * re-uploads to the existing Meta audience (no new audience creation).
   */
  const resyncListFromShopify = useCallback(async (listId) => {
    setResyncingListId(listId);
    setError(null);
    try {
      const res = await fetch(`/api/customer-lists/${listId}/resync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Resync failed");
      await loadLists();
    } catch (err) {
      console.error("[CustomerList] resync failed:", err);
      setError(err.message || "Resync failed");
    } finally {
      setResyncingListId(null);
    }
  }, [loadLists]);

  const pickExistingList = (listRow) => {
    // Pending lists route through meta_prompt so the user can confirm with
    // Meta (if possible) or opt into an estimated match count.
    if (listRow.status === "pending_meta") {
      setPendingList({
        id: listRow.id, source: listRow.source, name: listRow.name, row_count: listRow.row_count,
      });
      setMetaPromptKind(metaConnected ? "retry" : "connect");
      setPhase("meta_prompt");
      return;
    }
    finalizeList(listRow);
  };

  const confirmDeleteList = useCallback(async () => {
    if (!listToDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/customer-lists/${listToDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete list");
      }
      setExistingLists((prev) => prev.filter((l) => l.id !== listToDelete.id));
      // If the currently selected result was this list, reset the view.
      if (result?.listId === listToDelete.id) {
        setResult(null);
        setPhase("idle");
      }
      setListToDelete(null);
    } catch (err) {
      console.error("[CustomerList] delete failed:", err);
      setError(err.message || "Failed to delete list");
      setListToDelete(null);
    } finally {
      setDeleting(false);
    }
  }, [listToDelete, result]);

  const handleContinue = () => {
    if (result) onSelect(result);
  };

  const handleRefreshIntegrations = () => {
    refetchIntegrations?.();
    loadLists();
  };

  return (
    <>
      <div className="space-y-3">
        {phase === "idle" && (
          <div className="space-y-3">
            {/* Plain-language context: why we want the list + the match bar.
                Kept above the upload CTAs so the user reads the "why" first. */}
            <p className="text-[12px] text-ink/65 leading-snug px-1">
              Meta needs at least <span className="font-medium text-ink">100 matched customers</span> for a lookalike audience. Skip this step if your list is smaller.
            </p>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 px-1">
                Upload new
              </p>
              {shopifyConnected && (
                <SourceCard
                  Icon={ShoppingBagIcon}
                  label="Use my Shopify customers"
                  sub="Pull your customer list directly from your store"
                  onClick={createListFromShopify}
                  disabled={disabled}
                />
              )}
              <div className="relative">
                <SourceCard
                  Icon={ArrowUpTrayIcon}
                  label="Upload a CSV"
                  sub="Email column required, phone optional"
                  onClick={() => inputRef.current?.click()}
                  disabled={disabled}
                />
                <button
                  type="button"
                  onClick={() => setExampleOpen(true)}
                  className="absolute bottom-2 right-3 text-[11px] text-slate/60 hover:text-ink/80 transition-colors z-10"
                >
                  View example format
                </button>
              </div>
              {!shopifyConnected && (
                <SourceCard
                  Icon={ShoppingBagIcon}
                  label="Connect Shopify"
                  sub="Sync customers directly from your Shopify store"
                  onClick={() => openPanel("settings")}
                  disabled={disabled}
                />
              )}
            </div>

            {/* Saved lists appear below so users can reuse without re-uploading. */}
            {!loadingLists && existingLists.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 px-1">
                  Your saved lists
                </p>
                {existingLists.slice(0, 3).map((list) => (
                  <ExistingListRow
                    key={list.id}
                    list={list}
                    onPick={() => pickExistingList(list)}
                    onDelete={() => setListToDelete(list)}
                    onResync={() => resyncListFromShopify(list.id)}
                    resyncing={resyncingListId === list.id}
                    disabled={disabled}
                  />
                ))}
              </div>
            )}

            {error && (
              <ErrorPrompt
                error={error}
                needsReauth={needsShopifyReauth}
                shopDomain={shopDomain}
                shopifyProtectedBlock={shopifyProtectedBlock}
                onDismiss={() => { setError(null); setNeedsShopifyReauth(false); setShopifyProtectedBlock(false); }}
              />
            )}
          </div>
        )}

        {phase === "uploading" && (
          <div className="rounded-lg border border-slate/15 bg-paper p-4 flex items-center gap-2.5">
            <div className="w-4 h-4 border-2 border-plum/30 border-t-plum rounded-full animate-spin shrink-0" />
            <span className="text-[13px] text-ink/70">
              Saving your customer list...
            </span>
          </div>
        )}

        {phase === "meta_prompt" && pendingList && (
          <MetaConsentScreen
            pendingList={pendingList}
            kind={metaPromptKind}
            metaTosUrl={metaTosUrl}
            onConnectMeta={() => openPanel("settings")}
            onRefreshIntegrations={handleRefreshIntegrations}
            onRetryMeta={retryMetaUpload}
            onUseEstimation={useEstimation}
            onStartOver={reset}
            disabled={disabled}
          />
        )}

        {phase === "done" && result && (
          <ResultPanel
            result={result}
            onReset={reset}
            disabled={disabled}
          />
        )}

        <input ref={inputRef} type="file" accept=".csv" onChange={handleFileChange} className="hidden" />

        <IntakeFooter
          onBack={onPrev}
          onChatAbout={onChatAbout}
          onContinue={phase === "done" ? handleContinue : onSkip}
          continueLabel={phase === "done" ? "Continue" : "Skip"}
          continueDisabled={phase === "uploading" || phase === "meta_prompt"}
          disabled={disabled}
        />
      </div>

      <ExampleModal isOpen={exampleOpen} onClose={() => setExampleOpen(false)} />
      <DeleteListModal
        list={listToDelete}
        isOpen={!!listToDelete}
        onClose={() => setListToDelete(null)}
        onConfirm={confirmDeleteList}
        deleting={deleting}
      />
    </>
  );
}

function SourceCard({ Icon, label, sub, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-start gap-3 px-4 py-3 rounded-lg border text-left transition-colors
        ${disabled
          ? "border-slate/15 bg-paper cursor-not-allowed opacity-60"
          : "border-slate/15 bg-paper hover:border-plum/30 hover:bg-plum/[0.03]"
        }`}
    >
      <Icon className="w-4 h-4 text-slate/60 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-ink leading-snug">{label}</p>
        <p className="text-[11px] text-ink/55 leading-snug mt-1">{sub}</p>
      </div>
    </button>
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

function ExistingListRow({ list, onPick, onDelete, onResync, resyncing, disabled }) {
  const isShopify = list.source === "shopify";
  const Icon = isShopify ? ShoppingBagIcon : ArrowUpTrayIcon;

  const statusLabel =
    list.status === "uploaded"
      ? (list.meta_match_count != null
          ? `${list.meta_match_count.toLocaleString()} matched on Meta`
          : "Uploaded to Meta")
      : list.status === "pending_meta"
        ? "Pending Meta upload"
        : list.status === "failed"
          ? "Upload failed"
          : "Processing";

  const lastSynced = isShopify ? formatLastSynced(list.shopify_last_synced_at) : null;

  return (
    <div
      className={`group relative flex items-center gap-3 px-4 py-2.5 rounded-lg border border-slate/15 bg-paper transition-colors
        ${disabled ? "opacity-60" : "hover:border-plum/30 hover:bg-plum/[0.03]"}`}
    >
      <button
        type="button"
        onClick={onPick}
        disabled={disabled || resyncing}
        className="flex-1 flex items-center gap-3 text-left min-w-0 disabled:cursor-not-allowed"
      >
        <Icon className="w-4 h-4 text-slate/60 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-ink truncate">{list.name}</p>
          <p className="text-[11px] text-ink/55 mt-0.5 truncate">
            {list.row_count ? `${list.row_count.toLocaleString()} customers · ` : ""}
            {statusLabel}
            {lastSynced ? ` · ${lastSynced}` : ""}
          </p>
        </div>
      </button>

      {isShopify && list.status === "uploaded" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onResync?.(); }}
          disabled={disabled || resyncing}
          aria-label={`Refresh ${list.name} from Shopify`}
          title="Refresh from Shopify"
          className="shrink-0 p-1 rounded-md text-slate/50 hover:text-plum hover:bg-plum/5 transition-colors disabled:cursor-not-allowed"
        >
          <ArrowPathIcon className={`w-4 h-4 ${resyncing ? "animate-spin" : ""}`} />
        </button>
      )}

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
        disabled={disabled || resyncing}
        aria-label={`Delete ${list.name}`}
        className="shrink-0 p-1 rounded-md text-slate/50 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:cursor-not-allowed"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * Shown after CSV / Shopify upload when Meta couldn't auto-confirm the list
 * (not connected, or Custom Audience TOS not accepted). Design: compact
 * audience header + two equal-weight option rows (Meta / estimate), so the
 * user reads this as a real choice — not a primary action with a fallback.
 */
function MetaConsentScreen({
  pendingList,
  kind,
  metaTosUrl,
  onConnectMeta,
  onRefreshIntegrations,
  onRetryMeta,
  onUseEstimation,
  onStartOver,
  disabled,
}) {
  const rowCount = pendingList?.row_count || 0;
  const estimatedMatch = Math.floor(rowCount * 0.4);

  // Meta row content per variant. Body text is kept to ~2 lines and always
  // includes the "required before launch" note so the user knows skipping
  // is okay for now but not forever.
  const metaRow = (() => {
    if (kind === "tos") {
      return {
        title: "Accept Meta's Custom Audience Terms",
        body: "One-time acceptance on Meta. Required before you launch — you can skip now and accept later.",
        primary: { label: "Accept Terms", href: metaTosUrl },
        secondary: null,
      };
    }
    if (kind === "retry") {
      return {
        title: "Match with Meta",
        body: "Send your hashed list to Meta to count matches. Required before launch.",
        primary: { label: "Upload to Meta", onClick: onRetryMeta },
        secondary: null,
      };
    }
    return {
      title: "Connect Meta",
      body: "Takes about 3 minutes. Required before launch — you can skip now and connect later.",
      primary: { label: "Connect Meta", onClick: onConnectMeta },
      secondary: null,
    };
  })();

  return (
    <div className="space-y-3">
      {/* Compact audience header — one line, not a card */}
      <div className="flex items-center gap-2 px-1">
        <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <p className="text-[12px] text-ink/70 leading-snug flex-1 min-w-0 truncate">
          <span className="font-medium text-ink">{rowCount.toLocaleString()} customers</span> saved from {pendingList?.name || "your list"}
        </p>
        <button
          type="button"
          onClick={onStartOver}
          disabled={disabled}
          className="text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0"
        >
          Replace
        </button>
      </div>

      <p className="text-[12px] text-ink/65 leading-snug px-1">
        How should Blot size your audience?
      </p>

      {/* Row 1 — Meta (precise) */}
      <OptionRow
        title={metaRow.title}
        body={metaRow.body}
        primary={metaRow.primary}
        secondary={metaRow.secondary}
        disabled={disabled}
      />

      {/* Row 2 — Blot estimate */}
      <OptionRow
        title="Use Blot's estimate"
        body={
          <>
            About <span className="font-medium text-ink">{estimatedMatch.toLocaleString()} matches</span> (40% of your list). Most customer lists match 40–60% on Meta because not every email is tied to an active Facebook account. Blot stays conservative and confirms the real number at launch.
          </>
        }
        primary={{ label: "Use estimate", onClick: onUseEstimation }}
        secondary={null}
        disabled={disabled}
      />
    </div>
  );
}

function OptionRow({ title, body, primary, secondary, disabled }) {
  return (
    <div className="rounded-lg border border-slate/15 bg-paper p-3.5 space-y-2.5">
      <div className="space-y-1">
        <p className="text-[13px] font-medium text-ink leading-snug">{title}</p>
        <p className="text-[12px] text-ink/65 leading-snug">{body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {primary.href ? (
          <a
            href={primary.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-plum text-white text-[12px] font-medium hover:bg-plum/90 transition-colors"
          >
            {primary.label}
            <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
          </a>
        ) : (
          <button
            type="button"
            onClick={primary.onClick}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-plum text-white text-[12px] font-medium hover:bg-plum/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {primary.label}
          </button>
        )}
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            disabled={disabled}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors disabled:cursor-not-allowed"
          >
            <ArrowPathIcon className="w-3.5 h-3.5" />
            {secondary.label}
          </button>
        )}
      </div>
    </div>
  );
}

function DeleteListModal({ list, isOpen, onClose, onConfirm, deleting }) {
  if (!list) return null;
  return (
    <Modal isOpen={isOpen} onClose={deleting ? () => {} : onClose} title="Delete this list?" maxWidth="max-w-sm" showCloseButton={!deleting}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-[13px] text-ink/75 leading-snug">
            <span className="font-medium text-ink">{list.name}</span> will be removed from Blot.
          </p>
          <p className="text-[12px] text-ink/55 leading-snug">
            {list.status === "uploaded"
              ? "The audience will remain in Meta Ads Manager — remove it there if you also want it gone from Meta."
              : "This list hasn't been uploaded to Meta, so nothing else is affected."}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-3 py-1.5 text-[13px] text-ink/70 hover:text-ink transition-colors disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-3 py-1.5 text-[13px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {deleting ? "Deleting..." : "Delete list"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ResultPanel({ result, onReset, disabled }) {
  const isEstimated = result.viability === "estimated";
  const isProcessing = result.viability === "processing";
  const isFailed = result.status === "failed";

  const statusLine = (() => {
    if (isFailed) return "Upload failed.";
    if (isEstimated) {
      return (
        <>
          Estimated <span className="font-medium text-ink">~{(result.matchCount || 0).toLocaleString()} matches</span> on Meta. Blot will confirm with Meta at launch.
        </>
      );
    }
    if (isProcessing) {
      return (
        <>
          <span className="font-medium text-ink">{(result.rowCount || 0).toLocaleString()} customers</span> uploaded to Meta. Matching runs in the background — Blot will confirm the count when you launch.
        </>
      );
    }
    if (result.matchCount != null) {
      return (
        <>
          <span className="font-medium text-ink">{result.matchCount.toLocaleString()} matched</span> on Meta. {VIABILITY_LABELS[result.viability] || ""}
        </>
      );
    }
    return `${(result.rowCount || 0).toLocaleString()} customers saved.`;
  })();

  return (
    <div className="rounded-lg border border-slate/15 bg-paper p-3">
      <div className="flex items-start gap-2">
        {isFailed ? (
          <ExclamationTriangleIcon className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
        ) : (
          <CheckCircleIcon className={`w-4 h-4 mt-0.5 shrink-0 ${isEstimated ? "text-plum/70" : "text-emerald-500"}`} />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-ink leading-snug">
            {result.name || `${result.rowCount || 0} customers`}
          </p>
          <p className="text-[11px] text-ink/55 leading-snug mt-0.5">{statusLine}</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={disabled}
          className="text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0"
        >
          Replace
        </button>
      </div>
    </div>
  );
}

function ErrorPrompt({ error, needsReauth, shopDomain, shopifyProtectedBlock, onDismiss }) {
  const reauthHref = shopDomain
    ? `/api/integrations/shopify/connect?shop=${encodeURIComponent(shopDomain)}`
    : "/api/integrations/shopify/connect";
  return (
    <div className="rounded-md border border-amber-200/60 bg-amber-50/50 p-3 flex items-start gap-2">
      <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        {needsReauth && (
          <a
            href={reauthHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
          >
            Re-authorize Shopify
            <ArrowTopRightOnSquareIcon className="w-3 h-3" />
          </a>
        )}
        {shopifyProtectedBlock && (
          <div className="space-y-1">
            <p className="text-[11px] text-ink/60 leading-snug">
              Until the app is approved, upload a CSV instead.
            </p>
            <a
              href="https://shopify.dev/docs/apps/launch/protected-customer-data"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
            >
              View Shopify approval steps
              <ArrowTopRightOnSquareIcon className="w-3 h-3" />
            </a>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}

function ExampleModal({ isOpen, onClose }) {
  const rows = [
    { email: "alice@example.com", phone: "555-123-4567", ltv: "245.00" },
    { email: "bob@example.com", phone: "", ltv: "89.50" },
    { email: "carol@example.com", phone: "555-987-6543", ltv: "520.00" },
  ];
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="CSV format" maxWidth="max-w-lg" showCloseButton>
      <div className="space-y-3">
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
              {rows.map((r, i) => (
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
      </div>
    </Modal>
  );
}
