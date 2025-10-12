"use client";

import Link from "next/link";
import {
  SwatchIcon,
  PlusIcon,
  PencilIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";

export default function BrandingPage() {
  // Mock brand data - will be replaced with real data from database
  const brandColors = [
    { id: 1, name: "Primary Blue", hex: "#3B82F6", usage: "Buttons, Links" },
    { id: 2, name: "Dark Blue", hex: "#1E40AF", usage: "Headers" },
    { id: 3, name: "Light Gray", hex: "#F3F4F6", usage: "Backgrounds" },
    { id: 4, name: "Success Green", hex: "#10B981", usage: "Success states" },
  ];

  const brandFonts = [
    { id: 1, name: "Inter", type: "Primary", usage: "Body text" },
    { id: 2, name: "Poppins", type: "Heading", usage: "Headlines" },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Brand Identity</h1>
          <p className="text-gray-600 mt-2">
            Manage your brand colors, fonts, and visual identity
          </p>
        </div>
        <Link
          href="/campaigns/1"
          className="px-4 py-2 text-sm text-blue-600 hover:text-blue-700 border border-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
        >
          ← Back to Campaigns
        </Link>
      </div>

      {/* Brand Colors Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <SwatchIcon className="w-5 h-5 text-blue-600" />
            <h2 className="text-xl font-semibold text-gray-900">Brand Colors</h2>
          </div>
          <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <PlusIcon className="w-4 h-4" />
            Add Color
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {brandColors.map((color) => (
            <div
              key={color.id}
              className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-start justify-between mb-3">
                <div
                  className="w-16 h-16 rounded-lg border-2 border-gray-200"
                  style={{ backgroundColor: color.hex }}
                ></div>
                <div className="flex gap-1">
                  <button className="p-1 hover:bg-gray-100 rounded transition-colors">
                    <PencilIcon className="w-4 h-4 text-gray-500" />
                  </button>
                  <button className="p-1 hover:bg-red-50 rounded transition-colors">
                    <TrashIcon className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              </div>
              <h3 className="font-semibold text-gray-900 mb-1">{color.name}</h3>
              <p className="text-sm text-gray-600 mb-2">{color.hex}</p>
              <p className="text-xs text-gray-500">{color.usage}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Brand Fonts Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-gray-900">Typography</h2>
          <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <PlusIcon className="w-4 h-4" />
            Add Font
          </button>
        </div>

        <div className="space-y-4">
          {brandFonts.map((font) => (
            <div
              key={font.id}
              className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-2xl font-bold text-gray-900" style={{ fontFamily: font.name }}>
                      {font.name}
                    </h3>
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 text-xs font-medium rounded">
                      {font.type}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600">{font.usage}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    The quick brown fox jumps over the lazy dog
                  </p>
                </div>
                <div className="flex gap-1">
                  <button className="p-2 hover:bg-gray-100 rounded transition-colors">
                    <PencilIcon className="w-4 h-4 text-gray-500" />
                  </button>
                  <button className="p-2 hover:bg-red-50 rounded transition-colors">
                    <TrashIcon className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Brand Guidelines Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">Brand Guidelines</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Brand Voice
            </label>
            <textarea
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows="3"
              placeholder="Describe your brand voice and tone..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Target Audience
            </label>
            <textarea
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows="3"
              placeholder="Describe your target audience..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Key Messaging
            </label>
            <textarea
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows="3"
              placeholder="What are your key brand messages?"
            />
          </div>
          <button className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            Save Guidelines
          </button>
        </div>
      </div>
    </div>
  );
}

