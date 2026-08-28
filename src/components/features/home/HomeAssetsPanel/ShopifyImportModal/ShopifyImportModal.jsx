"use client";

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import ProductGrid from "./ProductGrid";
import useShopifyImport from "@/hooks/assets/useShopifyImport";
import useOAuthReconnect from "@/hooks/integrations/useOAuthReconnect";
import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function ShopifyImportModal({ isOpen, onClose, saveToProducts = true, checkTable = "assets" }) {
  const { openPanel } = useWorkspace();
  const { status, products, importResult, error, needsConnect, shop, fetchProducts, importImages, reset } = useShopifyImport({ saveToProducts, checkTable });
  const [selectedIds, setSelectedIds] = useState([]);
  const [reconnectFailed, setReconnectFailed] = useState(false);

  // Reconnect in a popup (the store domain is known), then resume the fetch.
  const { reconnect, reconnecting } = useOAuthReconnect({
    platform: "shopify",
    params: shop ? { shop } : undefined,
    onSuccess: () => { setReconnectFailed(false); fetchProducts(); },
    onError: () => setReconnectFailed(true),
  });

  useEffect(() => {
    if (isOpen && status === "idle") fetchProducts();
  }, [isOpen, status, fetchProducts]);

  const handleClose = () => {
    reset();
    setSelectedIds([]);
    onClose();
  };

  const handleToggle = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const title = status === "done"
    ? "Import complete"
    : status === "importing"
      ? "Importing images..."
      : "Import from Shopify";

  return (
    <Modal isOpen={isOpen} onClose={status === "importing" ? undefined : handleClose} title={title} maxWidth="max-w-lg">
      {status === "loading" && (
        <div className="flex items-center gap-3 py-6">
          <div className="w-5 h-5 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate">Loading products...</span>
        </div>
      )}

      {status === "selecting" && products.length === 0 && (
        <p className="text-sm text-slate py-4">No product images found in your Shopify store.</p>
      )}

      {status === "selecting" && products.length > 0 && (
        <div className="space-y-4">
          <ProductGrid products={products} selectedIds={selectedIds} onToggle={handleToggle} onSelectAll={setSelectedIds} />
          <button
            onClick={() => importImages(selectedIds)}
            disabled={selectedIds.length === 0}
            className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Import {selectedIds.length > 0 ? `${selectedIds.length} image${selectedIds.length > 1 ? "s" : ""}` : "Selected"}
          </button>
        </div>
      )}

      {status === "importing" && (
        <div className="flex items-center gap-3 py-6">
          <div className="w-5 h-5 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate">Importing product images...</span>
        </div>
      )}

      {status === "done" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-sage/30 bg-sage/10/50 p-3">
            <span className="text-sm text-sage-deep">
              Imported {importResult?.imported || 0} image{importResult?.imported !== 1 ? "s" : ""}
              {importResult?.failed > 0 && ` (${importResult.failed} failed)`}
            </span>
          </div>
          <button onClick={handleClose} className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium transition-colors">
            Done
          </button>
        </div>
      )}

      {status === "error" && (
        <div className="space-y-4">
          <p className="text-sm text-slate">{error}</p>
          {reconnectFailed && (
            <p className="text-sm text-apricot">Reconnect didn&apos;t complete. Try again, or connect in Settings.</p>
          )}
          <div className="flex items-center gap-2">
            {needsConnect === "reconnect" ? (
              <button
                onClick={() => { setReconnectFailed(false); reconnect(); }}
                disabled={reconnecting}
                className="px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium text-sm transition-colors disabled:opacity-60"
              >
                {reconnecting ? "Waiting for Shopify..." : "Reconnect Shopify"}
              </button>
            ) : needsConnect === "connect" ? (
              <button
                onClick={() => { handleClose(); openPanel("settings", { tab: "integrations" }); }}
                className="px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium text-sm transition-colors"
              >
                Go to Settings
              </button>
            ) : (
              <button onClick={fetchProducts} className="px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium text-sm transition-colors">
                Try again
              </button>
            )}
            <button onClick={handleClose} className="px-4 py-2 text-slate hover:text-ink text-sm font-medium transition-colors">
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
