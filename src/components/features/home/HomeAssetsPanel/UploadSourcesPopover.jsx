"use client";

import { useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { MenuItem } from "@/components/ui";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const SOURCES = [
  { key: "computer", label: "Your computer", icon: "component" },
  { key: "canva", label: "Canva", icon: "/integrations/greyscale/canva_greyscale.png" },
  { key: "shopify", label: "Shopify", icon: "/integrations/greyscale/shopify_greyscale.png" },
];

export default function UploadSourcesPopover({
  onClose,
  onComputerUpload,
  onCanvaImport,
  onShopifyImport,
  canvaConnected,
  shopifyConnected,
  position,
}) {
  const ref = useRef(null);
  const { openPanel } = useWorkspace();

  const handleConnect = useCallback(() => {
    openPanel("integrations");
    onClose();
  }, [openPanel, onClose]);

  // Close on click outside
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const actions = {
    computer: { onClick: () => { onComputerUpload(); onClose(); }, connected: true },
    canva: { onClick: () => { onCanvaImport(); onClose(); }, connected: canvaConnected },
    shopify: { onClick: () => { onShopifyImport(); onClose(); }, connected: shopifyConnected },
  };

  const content = (
    <div ref={ref} className="min-w-[170px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
      {SOURCES.map((src) => {
        const { onClick, connected } = actions[src.key];
        return (
          <MenuItem
            key={src.key}
            onClick={connected ? onClick : handleConnect}
            icon={src.key === "computer" ? ArrowUpTrayIcon : null}
            iconSrc={src.key === "computer" ? null : src.icon}
            iconAlt={src.label}
            trailing={!connected ? <span className="text-[11px] text-plum">Connect</span> : null}
          >
            {src.label}
          </MenuItem>
        );
      })}
    </div>
  );

  if (typeof position === "object" && position.top != null) {
    return createPortal(
      <div className="fixed z-[100]" style={{ top: position.top, left: position.left }}>
        {content}
      </div>,
      document.body,
    );
  }

  return (
    <div className="absolute right-0 top-full mt-1 z-50">
      {content}
    </div>
  );
}
