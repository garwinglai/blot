import { FolderIcon } from "@heroicons/react/24/outline";

export default function EmptyAssetsState({ message = "No assets found" }) {
  return (
    <div className="text-center py-12">
      <FolderIcon className="w-16 h-16 text-neutral-dark/30 mx-auto mb-4" />
      <p className="text-neutral-dark font-light">{message}</p>
    </div>
  );
}
