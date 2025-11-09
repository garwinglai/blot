import {
  PhotoIcon,
  VideoCameraIcon,
  DocumentIcon,
  FolderIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";

function getAssetIcon(type) {
  switch (type) {
    case "image":
      return <PhotoIcon className="w-8 h-8 text-primary" />;
    case "video":
      return <VideoCameraIcon className="w-8 h-8 text-primary-light" />;
    case "document":
      return <DocumentIcon className="w-8 h-8 text-accent" />;
    default:
      return <FolderIcon className="w-8 h-8 text-neutral-dark" />;
  }
}

export default function AssetCard({ asset, onClick, onDelete }) {
  const handleDelete = (e) => {
    e.stopPropagation();
    onDelete?.(asset.id);
  };

  return (
    <div
      onClick={onClick}
      className="bg-white border border-neutral-dark/10 rounded-2xl p-4 hover:border-primary/30 transition-all duration-300 cursor-pointer group relative"
    >
      {/* Delete button */}
      <button
        onClick={handleDelete}
        className="absolute top-2 right-2 p-1.5 bg-white rounded-lg shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 hover:bg-red-50"
        title="Delete asset"
      >
        <TrashIcon className="w-4 h-4 text-brand-red" />
      </button>

      <div className="flex flex-col items-center">
        <div className="w-full h-32 bg-white/60 rounded-xl flex items-center justify-center mb-3 group-hover:bg-white/80 transition-all duration-300">
          {asset.url ? (
            <img
              src={asset.url}
              alt={asset.name}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            getAssetIcon(asset.type)
          )}
        </div>
        <div className="w-full">
          <h3 className="font-light text-bg-dark text-sm truncate mb-1">
            {asset.name}
          </h3>
          <div className="flex justify-between text-xs text-neutral-dark/70">
            <span>{asset.size}</span>
            <span>{asset.date}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
