"use client";

import { useState } from "react";
import { EllipsisVerticalIcon, TrashIcon, ArrowDownTrayIcon, PencilIcon } from "@heroicons/react/24/outline";

/**
 * Single ad card in the gallery grid
 */
export default function AdCard({ ad, onEdit, onDelete, onDownload }) {
  const [showMenu, setShowMenu] = useState(false);

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const handleDelete = async () => {
    if (confirm("Are you sure you want to delete this ad?")) {
      await onDelete(ad.id);
    }
    setShowMenu(false);
  };

  return (
    <div className="group relative bg-card rounded-xl border border-silver/30 overflow-hidden hover:shadow-lg transition-shadow">
      {/* Image */}
      <div className="relative aspect-[4/3] bg-silver/10">
        <img
          src={ad.image_url}
          alt={ad.title || "Generated ad"}
          className="w-full h-full object-cover"
        />

        {/* Status Badge */}
        <div className="absolute top-2 left-2">
          <span className={`px-2 py-1 text-xs font-medium rounded-full ${
            ad.status === "exported"
              ? "bg-sage/10 text-sage-deep"
              : ad.status === "editing"
              ? "bg-plum/10 text-plum"
              : "bg-silver/80 text-slate"
          }`}>
            {ad.status}
          </span>
        </div>

        {/* Hover Actions */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button
            onClick={() => onEdit(ad)}
            className="p-2 bg-raised rounded-lg hover:bg-silver/20 transition-colors"
            title="Edit"
          >
            <PencilIcon className="w-5 h-5 text-ink" />
          </button>
          <button
            onClick={() => onDownload(ad)}
            className="p-2 bg-raised rounded-lg hover:bg-silver/20 transition-colors"
            title="Download"
          >
            <ArrowDownTrayIcon className="w-5 h-5 text-ink" />
          </button>
        </div>
      </div>

      {/* Info */}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-medium text-ink truncate">
              {ad.title || "Untitled Ad"}
            </h3>
            <p className="text-xs text-slate mt-0.5">
              {formatDate(ad.created_at)}
            </p>
          </div>

          {/* Menu */}
          <div className="relative">
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="p-1 rounded hover:bg-silver/20 transition-colors"
            >
              <EllipsisVerticalIcon className="w-4 h-4 text-slate" />
            </button>

            {showMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowMenu(false)}
                />
                <div className="absolute right-0 top-full mt-1 z-20 bg-raised rounded-lg shadow-lg border border-silver/30 py-1 min-w-[120px]">
                  <button
                    onClick={handleDelete}
                    className="w-full px-3 py-2 text-left text-sm text-apricot-deep hover:bg-apricot/10 flex items-center gap-2"
                  >
                    <TrashIcon className="w-4 h-4" />
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
