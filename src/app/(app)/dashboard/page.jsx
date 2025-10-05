"use client";

import { useState } from "react";
import { requireAuth } from "@/lib/auth";
import { 
  HomeIcon, 
  LinkIcon, 
  SparklesIcon, 
  PhotoIcon,
  SwatchIcon,
  BuildingOfficeIcon,
  PencilIcon,
  PlusIcon,
  XMarkIcon
} from "@heroicons/react/24/outline";

export default function DashboardPage() {
  const [url, setUrl] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [brandSets, setBrandSets] = useState([
    {
      id: 0,
      name: "Lumi AI",
      website: "https://lumi-ai.com",
      colors: [
        { hex: "#3B82F6", name: "Primary Blue" },
        { hex: "#1E40AF", name: "Dark Blue" },
        { hex: "#F3F4F6", name: "Light Gray" },
        { hex: "#111827", name: "Dark Gray" },
        { hex: "#10B981", name: "Success Green" },
        { hex: "#F59E0B", name: "Warning Orange" }
      ],
      logo: "/logo/lumi-logo.png",
      businessInfo: {
        name: "Lumi AI",
        description: "AI-powered marketing assistant that helps businesses create compelling campaigns and analyze brand performance",
        industry: "Artificial Intelligence & Marketing",
        socialMedia: {
          twitter: "@lumi_ai",
          linkedin: "linkedin.com/company/lumi-ai",
          instagram: "@lumi.ai"
        }
      },
      images: [
        "/logo/lumi-logo.png",
        "/logo/logo-only.png"
      ]
    }
  ]);
  const [error, setError] = useState(null);
  const [editingSection, setEditingSection] = useState(null);
  const [editingBrandSetName, setEditingBrandSetName] = useState(null);
  const [tempBrandSetName, setTempBrandSetName] = useState("");

  const handleEditSection = (section) => {
    setEditingSection(section);
    // TODO: Implement edit functionality
    console.log(`Editing ${section} section`);
  };

  const handleNewBrandSet = () => {
    const newId = Math.max(...brandSets.map(set => set.id), -1) + 1;
    const newBrandSet = {
      id: newId,
      name: `Brand Set ${newId + 1}`,
      website: "",
      colors: [],
      logo: "",
      businessInfo: {
        name: "",
        description: "",
        industry: "",
        socialMedia: {
          twitter: "",
          linkedin: "",
          instagram: ""
        }
      },
      images: []
    };
    setBrandSets([...brandSets, newBrandSet]);
    setActiveTab(newId);
    setUrl("");
  };

  const handleDeleteBrandSet = (id) => {
    if (brandSets.length <= 1) return; // Don't delete the last brand set
    const newBrandSets = brandSets.filter(set => set.id !== id);
    setBrandSets(newBrandSets);
    if (activeTab === id) {
      setActiveTab(newBrandSets[0].id);
    }
  };

  const getCurrentBrandSet = () => {
    return brandSets.find(set => set.id === activeTab) || brandSets[0];
  };

  const handleDoubleClickBrandSetName = (brandSetId, currentName) => {
    setEditingBrandSetName(brandSetId);
    setTempBrandSetName(currentName);
  };

  const handleSaveBrandSetName = (brandSetId) => {
    if (tempBrandSetName.trim()) {
      setBrandSets(prevSets =>
        prevSets.map(set =>
          set.id === brandSetId
            ? { ...set, name: tempBrandSetName.trim() }
            : set
        )
      );
    }
    setEditingBrandSetName(null);
    setTempBrandSetName("");
  };

  const handleCancelBrandSetNameEdit = () => {
    setEditingBrandSetName(null);
    setTempBrandSetName("");
  };

  const handleKeyPress = (e, brandSetId) => {
    if (e.key === 'Enter') {
      handleSaveBrandSetName(brandSetId);
    } else if (e.key === 'Escape') {
      handleCancelBrandSetNameEdit();
    }
  };

  const handleUrlSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;

    setIsAnalyzing(true);
    setError(null);

    try {
      // Simulate API call to analyze URL and extract brand information
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Mock brand data - in real implementation, this would come from your API
      const mockBrandData = {
        website: url,
        colors: [
          { hex: "#3B82F6", name: "Primary Blue" },
          { hex: "#1E40AF", name: "Dark Blue" },
          { hex: "#F3F4F6", name: "Light Gray" },
          { hex: "#111827", name: "Dark Gray" }
        ],
        logo: "/logo/lumi-logo.png", // Mock logo
        businessInfo: {
          name: "Sample Company",
          description: "AI Marketing Assistant",
          industry: "Technology",
          socialMedia: {
            twitter: "@sample_company",
            linkedin: "linkedin.com/company/sample-company"
          }
        },
        images: [
          "/logo/lumi-logo.png",
          "/logo/logo-only.png"
        ]
      };

      // Update the current brand set with the new data
      setBrandSets(prevSets => 
        prevSets.map(set => 
          set.id === activeTab 
            ? { ...set, ...mockBrandData, name: mockBrandData.businessInfo.name }
            : set
        )
      );
    } catch (err) {
      setError("Failed to analyze URL. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2 bg-blue-100 rounded-lg">
          <HomeIcon className="w-6 h-6 text-blue-600" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
      </div>

      {/* Brand Sets Tabs */}
      <div className="mb-6">
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {brandSets.map((brandSet) => (
            <div
              key={brandSet.id}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                activeTab === brandSet.id
                  ? "bg-blue-50 border-blue-200 text-blue-700"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
              onClick={() => setActiveTab(brandSet.id)}
            >
              {editingBrandSetName === brandSet.id ? (
                <input
                  type="text"
                  value={tempBrandSetName}
                  onChange={(e) => setTempBrandSetName(e.target.value)}
                  onBlur={() => handleSaveBrandSetName(brandSet.id)}
                  onKeyDown={(e) => handleKeyPress(e, brandSet.id)}
                  className="text-sm font-medium bg-transparent border-none outline-none focus:ring-0 p-0 min-w-0 flex-1"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span 
                  className="text-sm font-medium cursor-pointer"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleDoubleClickBrandSetName(brandSet.id, brandSet.name);
                  }}
                  title="Double-click to edit name"
                >
                  {brandSet.name}
                </span>
              )}
              {brandSets.length > 1 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteBrandSet(brandSet.id);
                  }}
                  className="p-1 hover:bg-gray-200 rounded-full transition-colors duration-200"
                  title="Delete brand set"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={handleNewBrandSet}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-dashed border-gray-300 text-gray-500 hover:border-blue-300 hover:text-blue-600 hover:bg-blue-50 transition-colors duration-200 cursor-pointer whitespace-nowrap"
          >
            <PlusIcon className="w-4 h-4" />
            <span className="text-sm font-medium">New Brand Set</span>
          </button>
        </div>
      </div>

      {/* URL Analysis Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
        <div className="flex items-center gap-2 mb-4">
          <LinkIcon className="w-5 h-5 text-blue-600" />
          <h2 className="text-xl font-semibold text-gray-900">Brand Analysis</h2>
        </div>
        <p className="text-gray-600 mb-6">
          Enter a website URL to automatically extract brand colors, business information, and images for your brand set.
        </p>
        
        <form onSubmit={handleUrlSubmit} className="flex gap-3">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com or social media profile URL"
            className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            disabled={isAnalyzing}
          />
          <button
            type="submit"
            disabled={isAnalyzing || !url.trim()}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 flex items-center gap-2 cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                Analyzing...
              </>
            ) : (
              <>
                <SparklesIcon className="w-4 h-4" />
                Analyze
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-600 text-sm">{error}</p>
          </div>
        )}
      </div>

      {/* Brand Data Display */}
      {(() => {
        const currentBrandSet = getCurrentBrandSet();
        const hasData = currentBrandSet.website && currentBrandSet.businessInfo.name;
        
        if (!hasData) {
          return (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
              <div className="max-w-md mx-auto">
                <div className="w-16 h-16 bg-gray-100 rounded-full mx-auto mb-4 flex items-center justify-center">
                  <LinkIcon className="w-8 h-8 text-gray-400" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">No Brand Data Yet</h3>
                <p className="text-gray-600 mb-6">
                  Enter a website URL above to automatically extract brand colors, business information, and images for this brand set.
                </p>
              </div>
            </div>
          );
        }

        return (
        <div className="space-y-6">
          {/* Business Information */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BuildingOfficeIcon className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-gray-900">Business Information</h3>
              </div>
              <button
                onClick={() => handleEditSection('business')}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 cursor-pointer"
                title="Edit business information"
              >
                <PencilIcon className="w-4 h-4 text-gray-500 hover:text-blue-600" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Company Name</p>
                <p className="font-medium text-gray-900">{currentBrandSet.businessInfo.name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Industry</p>
                <p className="font-medium text-gray-900">{currentBrandSet.businessInfo.industry}</p>
              </div>
              <div className="md:col-span-2">
                <p className="text-sm text-gray-500">Description</p>
                <p className="font-medium text-gray-900">{currentBrandSet.businessInfo.description}</p>
              </div>
              <div className="md:col-span-2">
                <p className="text-sm text-gray-500 mb-2">Social Media</p>
                <div className="flex flex-wrap gap-3">
                  {currentBrandSet.businessInfo.socialMedia.twitter && (
                    <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm font-medium">
                      {currentBrandSet.businessInfo.socialMedia.twitter}
                    </span>
                  )}
                  {currentBrandSet.businessInfo.socialMedia.linkedin && (
                    <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm font-medium">
                      {currentBrandSet.businessInfo.socialMedia.linkedin}
                    </span>
                  )}
                  {currentBrandSet.businessInfo.socialMedia.instagram && (
                    <span className="px-3 py-1 bg-pink-50 text-pink-700 rounded-full text-sm font-medium">
                      {currentBrandSet.businessInfo.socialMedia.instagram}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Brand Colors */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <SwatchIcon className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-gray-900">Brand Colors</h3>
              </div>
              <button
                onClick={() => handleEditSection('colors')}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 cursor-pointer"
                title="Edit brand colors"
              >
                <PencilIcon className="w-4 h-4 text-gray-500 hover:text-blue-600" />
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {currentBrandSet.colors.map((color, index) => (
                <div key={index} className="text-center">
                  <div 
                    className="w-16 h-16 rounded-lg mx-auto mb-2 border border-gray-200"
                    style={{ backgroundColor: color.hex }}
                  ></div>
                  <p className="text-sm font-medium text-gray-900">{color.name}</p>
                  <p className="text-xs text-gray-500">{color.hex}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Brand Assets */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <PhotoIcon className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-gray-900">Brand Assets</h3>
              </div>
              <button
                onClick={() => handleEditSection('assets')}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 cursor-pointer"
                title="Edit brand assets"
              >
                <PencilIcon className="w-4 h-4 text-gray-500 hover:text-blue-600" />
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {currentBrandSet.images.map((image, index) => (
                <div key={index} className="text-center">
                  <div className="w-20 h-20 bg-gray-100 rounded-lg mx-auto mb-2 flex items-center justify-center">
                    <PhotoIcon className="w-8 h-8 text-gray-400" />
                  </div>
                  <p className="text-xs text-gray-500">Asset {index + 1}</p>
                </div>
              ))}
            </div>
          </div>

        </div>
        );
      })()}
    </div>
  );
}
