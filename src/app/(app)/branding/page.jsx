"use client";

import { useState } from "react";
import {
  PaintBrushIcon,
  EyeIcon,
  DocumentTextIcon,
  PhotoIcon,
  SparklesIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";

export default function BrandingPage() {
  const [selectedBrand, setSelectedBrand] = useState("modern");
  const [selectedColor, setSelectedColor] = useState("blue");

  const brandStyles = [
    {
      id: "modern",
      name: "Modern",
      description: "Clean, minimalist design with bold typography",
      preview: "LUMI",
      className: "font-bold text-2xl tracking-wider",
    },
    {
      id: "classic",
      name: "Classic",
      description: "Traditional, professional appearance",
      preview: "Lumi",
      className: "font-serif text-2xl",
    },
    {
      id: "creative",
      name: "Creative",
      description: "Playful, artistic design with personality",
      preview: "Lumi",
      className: "font-bold text-2xl italic",
    },
  ];

  const colorPalettes = [
    {
      id: "blue",
      name: "Ocean Blue",
      primary: "bg-blue-600",
      secondary: "bg-blue-100",
      accent: "bg-blue-50",
    },
    {
      id: "purple",
      name: "Royal Purple",
      primary: "bg-purple-600",
      secondary: "bg-purple-100",
      accent: "bg-purple-50",
    },
    {
      id: "green",
      name: "Forest Green",
      primary: "bg-green-600",
      secondary: "bg-green-100",
      accent: "bg-green-50",
    },
    {
      id: "orange",
      name: "Sunset Orange",
      primary: "bg-orange-600",
      secondary: "bg-orange-100",
      accent: "bg-orange-50",
    },
  ];

  const brandingAssets = [
    {
      title: "Logo Variations",
      description: "Primary, secondary, and monochrome versions",
      icon: PhotoIcon,
      count: "12 files",
    },
    {
      title: "Brand Guidelines",
      description: "Complete style guide and usage rules",
      icon: DocumentTextIcon,
      count: "1 PDF",
    },
    {
      title: "Color Palette",
      description: "Primary, secondary, and accent colors",
      icon: PaintBrushIcon,
      count: "8 colors",
    },
    {
      title: "Typography",
      description: "Font families and text styles",
      icon: DocumentTextIcon,
      count: "3 fonts",
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-blue-100 rounded-lg">
              <PaintBrushIcon className="w-6 h-6 text-blue-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-900">Branding Center</h1>
          </div>
          <p className="text-gray-600 text-lg">
            Create and manage your brand identity with AI-powered design tools
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Brand Style Selection */}
          <div className="lg:col-span-2 space-y-8">
            {/* Brand Style */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <SparklesIcon className="w-5 h-5 text-blue-600" />
                <h2 className="text-xl font-semibold text-gray-900">Brand Style</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {brandStyles.map((style) => (
                  <button
                    key={style.id}
                    onClick={() => setSelectedBrand(style.id)}
                    className={`p-4 rounded-lg border-2 transition-all duration-200 cursor-pointer ${
                      selectedBrand === style.id
                        ? "border-blue-500 bg-blue-50"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="text-center">
                      <div className={`mb-3 ${style.className} text-gray-900`}>
                        {style.preview}
                      </div>
                      <h3 className="font-medium text-gray-900 mb-1">{style.name}</h3>
                      <p className="text-sm text-gray-500">{style.description}</p>
                    </div>
                    {selectedBrand === style.id && (
                      <div className="flex justify-center mt-3">
                        <CheckCircleIcon className="w-5 h-5 text-blue-600" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Palette */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <PaintBrushIcon className="w-5 h-5 text-blue-600" />
                <h2 className="text-xl font-semibold text-gray-900">Color Palette</h2>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {colorPalettes.map((palette) => (
                  <button
                    key={palette.id}
                    onClick={() => setSelectedColor(palette.id)}
                    className={`p-4 rounded-lg border-2 transition-all duration-200 cursor-pointer ${
                      selectedColor === palette.id
                        ? "border-blue-500 bg-blue-50"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex gap-1">
                        <div className={`w-8 h-8 rounded ${palette.primary}`}></div>
                        <div className={`w-8 h-8 rounded ${palette.secondary}`}></div>
                        <div className={`w-8 h-8 rounded ${palette.accent}`}></div>
                      </div>
                      <h3 className="font-medium text-gray-900 text-sm">{palette.name}</h3>
                    </div>
                    {selectedColor === palette.id && (
                      <div className="flex justify-center mt-2">
                        <CheckCircleIcon className="w-4 h-4 text-blue-600" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Preview */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <EyeIcon className="w-5 h-5 text-blue-600" />
                <h2 className="text-xl font-semibold text-gray-900">Preview</h2>
              </div>
              
              <div className="bg-gray-50 rounded-lg p-8">
                <div className="text-center">
                  <div className={`mb-4 ${brandStyles.find(s => s.id === selectedBrand)?.className} text-gray-900`}>
                    LUMI
                  </div>
                  <p className="text-gray-600 mb-6">
                    Your AI-powered creative assistant
                  </p>
                  <button className={`px-6 py-2 rounded-lg text-white font-medium transition-colors duration-200 cursor-pointer ${
                    colorPalettes.find(c => c.id === selectedColor)?.primary
                  } hover:opacity-90`}>
                    Get Started
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Branding Assets */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Branding Assets</h3>
              <div className="space-y-3">
                {brandingAssets.map((asset, index) => (
                  <div key={index} className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors duration-150 cursor-pointer">
                    <div className="p-2 bg-gray-100 rounded-lg">
                      <asset.icon className="w-4 h-4 text-gray-600" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-medium text-gray-900 text-sm">{asset.title}</h4>
                      <p className="text-xs text-gray-500">{asset.description}</p>
                    </div>
                    <span className="text-xs text-gray-400">{asset.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Actions</h3>
              <div className="space-y-3">
                <button className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors duration-200 flex items-center justify-center gap-2 cursor-pointer">
                  <SparklesIcon className="w-4 h-4" />
                  Generate Brand Kit
                </button>
                <button className="w-full border border-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-50 transition-colors duration-200 flex items-center justify-center gap-2 cursor-pointer">
                  <DocumentTextIcon className="w-4 h-4" />
                  Download Assets
                </button>
                <button className="w-full border border-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-50 transition-colors duration-200 flex items-center justify-center gap-2 cursor-pointer">
                  <EyeIcon className="w-4 h-4" />
                  Preview in App
                </button>
              </div>
            </div>

            {/* Recent Activity */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Activity</h3>
              <div className="space-y-3">
                <div className="text-sm">
                  <p className="text-gray-900">Updated logo variations</p>
                  <p className="text-gray-500">2 hours ago</p>
                </div>
                <div className="text-sm">
                  <p className="text-gray-900">Generated new color palette</p>
                  <p className="text-gray-500">1 day ago</p>
                </div>
                <div className="text-sm">
                  <p className="text-gray-900">Created brand guidelines</p>
                  <p className="text-gray-500">3 days ago</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
