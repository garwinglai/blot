import { useState } from "react";
import { EllipsisVerticalIcon, PencilIcon, TrashIcon } from "@heroicons/react/24/outline";
import DropdownMenu, { DropdownMenuItem } from "@/components/ui/DropdownMenu";

export default function BrandColorCard({ color, onEdit, onDelete }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <div className="bg-white border border-neutral-dark/10 rounded-2xl overflow-hidden hover:border-primary/30 transition-all duration-300 relative">
      <div className="relative">
        <div
          className="w-full h-32 border-b-2 border-neutral-dark/10"
          style={{ backgroundColor: color.hex }}
        />
        <div className="absolute top-2 right-2">
          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="p-1 bg-white/90 hover:bg-white rounded-full transition-all duration-300 shadow-sm"
          >
            <EllipsisVerticalIcon className="w-5 h-5 text-neutral-dark" />
          </button>

          {isMenuOpen && (
            <DropdownMenu onClose={() => setIsMenuOpen(false)}>
              <DropdownMenuItem
                icon={PencilIcon}
                label="Edit"
                onClick={() => {
                  onEdit(color);
                  setIsMenuOpen(false);
                }}
              />
              <DropdownMenuItem
                icon={TrashIcon}
                label="Delete"
                variant="danger"
                onClick={() => {
                  onDelete(color);
                  setIsMenuOpen(false);
                }}
              />
            </DropdownMenu>
          )}
        </div>
      </div>
      <div className="p-4">
        <h3 className="font-light text-bg-dark mb-2">{color.name}</h3>
        <p className="text-xs text-neutral-dark mb-1">{color.hex}</p>
        <p className="text-xs text-neutral-dark">RGB({color.rgb})</p>
      </div>
    </div>
  );
}
