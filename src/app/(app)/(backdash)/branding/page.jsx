"use client";

import { useState, useRef, useEffect } from "react";
import {
  PlusIcon,
  PencilIcon,
  TrashIcon,
  EllipsisVerticalIcon,
  SwatchIcon,
  DocumentTextIcon,
} from "@heroicons/react/24/outline";
import InfoPopover from "@/components/ui/InfoPopover";

export default function BrandingPage() {
  const [openMenuId, setOpenMenuId] = useState(null);

  const infoItems = [
    { label: "Brand colours", text: "Lumi will prioritise using your brand colours in all campaigns." },
    { label: "Brand guidelines", text: "your brand guidelines will help curate Lumi's focus on your campaigns." },
    { label: "Always evolving", text: "update your branding anytime to keep Lumi aligned with your vision." },
  ];

  // Mock brand data - will be replaced with real data from database
  const brandColors = [
    { id: 1, name: "Primary Blue", hex: "#3B82F6", rgb: "59, 130, 246", usage: "Buttons, Links" },
    { id: 2, name: "Dark Blue", hex: "#1E40AF", rgb: "30, 64, 175", usage: "Headers" },
    { id: 3, name: "Light Gray", hex: "#F3F4F6", rgb: "243, 244, 246", usage: "Backgrounds" },
    { id: 4, name: "Success Green", hex: "#10B981", rgb: "16, 185, 129", usage: "Success states" },
  ];

  // Color menu dropdown component
  function ColorMenu({ onClose, onEdit, onDelete }) {
    const menuRef = useRef(null);

    useEffect(() => {
      const handleClickOutside = (event) => {
        if (menuRef.current && !menuRef.current.contains(event.target)) {
          onClose();
        }
      };

      const handleEscape = (event) => {
        if (event.key === "Escape") {
          onClose();
        }
      };

      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleEscape);

      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
        document.removeEventListener("keydown", handleEscape);
      };
    }, [onClose]);

    return (
      <div
        ref={menuRef}
        className="absolute right-0 top-8 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-[100]"
      >
        <button
          onClick={onEdit}
          className="w-full flex items-center px-4 py-2 text-sm text-left hover:bg-gray-50 transition-colors duration-150 cursor-pointer text-gray-700"
        >
          <PencilIcon className="w-4 h-4 mr-3 flex-shrink-0" />
          Edit
        </button>
        <button
          onClick={onDelete}
          className="w-full flex items-center px-4 py-2 text-sm text-left hover:bg-red-50 transition-colors duration-150 cursor-pointer text-red-600"
        >
          <TrashIcon className="w-4 h-4 mr-3 flex-shrink-0" />
          Delete
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full pt-16 sm:pt-20 lg:pt-24">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">Branding</h1>
        <div className="text-neutral-dark flex items-center gap-2">
          <InfoPopover items={infoItems} />
          <span>Manage brand colours, visual identity, or anything else you'd like Lumi to always remember.</span>
        </div>
      </div>

      {/* Brand Colors Section */}
      <div className="mb-12 max-w-5xl">
        <div className="mb-4">
          <h2 className="text-xl font-light text-bg-dark">Brand colors</h2>
        </div>
        <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
          {/* Colors Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 mb-4">
          {brandColors.map((color) => (
            <div
              key={color.id}
              className="bg-white border border-neutral-dark/10 rounded-2xl overflow-hidden hover:border-primary/30 transition-all duration-300 relative"
            >
              <div className="relative">
                <div
                  className="w-full h-32 border-b-2 border-neutral-dark/10"
                  style={{ backgroundColor: color.hex }}
                ></div>
                <div className="absolute top-2 right-2">
                  <button
                    onClick={() => setOpenMenuId(openMenuId === color.id ? null : color.id)}
                    className="p-1 bg-white/90 hover:bg-white rounded-full transition-all duration-300 shadow-sm"
                  >
                    <EllipsisVerticalIcon className="w-5 h-5 text-neutral-dark" />
                  </button>

                  {openMenuId === color.id && (
                    <ColorMenu
                      onClose={() => setOpenMenuId(null)}
                      onEdit={() => {
                        console.log('Edit color:', color.id);
                        setOpenMenuId(null);
                      }}
                      onDelete={() => {
                        console.log('Delete color:', color.id);
                        setOpenMenuId(null);
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="p-4">
                <h3 className="font-light text-bg-dark mb-2">{color.name}</h3>
                <p className="text-xs text-neutral-dark mb-1">{color.hex}</p>
                <p className="text-xs text-neutral-dark">RGB({color.rgb})</p>
              </div>
            </div>
          ))}
        </div>

        {/* Add Color Button */}
        <button className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-primary/10 transition-all duration-300 font-light">
          <div className="relative flex items-center justify-center w-4 h-4">
            <div className="absolute inset-0 bg-primary/20 rounded-full animate-pulse"></div>
            <div className="relative w-4 h-4 bg-primary rounded-full flex items-center justify-center">
              <PlusIcon className="w-3 h-3 text-bg-light" strokeWidth={2.5} />
            </div>
          </div>
          <span className="text-sm text-primary">Add color</span>
        </button>
        </div>
      </div>

      {/* Brand Guidelines Section */}
      <div className="max-w-5xl">
        <div className="mb-4">
          <h2 className="text-xl font-light text-bg-dark">Brand guidelines</h2>
        </div>
        <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
          <div className="space-y-6">
          <div>
            <label className="block text-sm font-light text-neutral-dark mb-2">
              Brand voice
            </label>
            <textarea
              className="w-full px-4 py-3 border border-neutral-dark/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 font-light transition-all duration-300 resize-none overflow-hidden"
              rows="1"
              placeholder="Friendly, approachable, and empowering—we speak like a helpful guide..."
              onInput={(e) => {
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
            />
          </div>
          <div>
            <label className="block text-sm font-light text-neutral-dark mb-2">
              Target audience
            </label>
            <textarea
              className="w-full px-4 py-3 border border-neutral-dark/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 font-light transition-all duration-300 resize-none overflow-hidden"
              rows="1"
              placeholder="Small business owners aged 25-45 looking to grow their online presence..."
              onInput={(e) => {
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
            />
          </div>
          <div>
            <label className="block text-sm font-light text-neutral-dark mb-2">
              Key messaging
            </label>
            <textarea
              className="w-full px-4 py-3 border border-neutral-dark/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 font-light transition-all duration-300 resize-none overflow-hidden"
              rows="1"
              placeholder="Affordable AI-powered marketing that saves time and drives real results..."
              onInput={(e) => {
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
            />
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

