import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";

export default function UploadButton({ onClick, isUploading }) {
  return (
    <div className="mb-8 max-w-xs">
      <button
        onClick={onClick}
        disabled={isUploading}
        className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg hover:bg-primary-light transition-all duration-300 bg-primary text-white mb-2 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ArrowUpTrayIcon className="w-4 h-4 text-white" />
        <span className="text-sm font-light">
          {isUploading ? "Uploading..." : "Upload assets"}
        </span>
      </button>
      <p className="text-xs text-neutral-dark/70 text-center">
        JPG, PNG, GIF, MP4, MOV, PDF (Max 50MB)
      </p>
    </div>
  );
}
