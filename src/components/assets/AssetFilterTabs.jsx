const tabs = [
  { id: "all", label: "All" },
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "document", label: "Documents" },
];

export default function AssetFilterTabs({ activeTab, onTabChange }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-light transition-all duration-300 whitespace-nowrap ${
            activeTab === tab.id
              ? "bg-neutral-dark/10 text-bg-dark"
              : "text-neutral-dark hover:bg-white/80"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
