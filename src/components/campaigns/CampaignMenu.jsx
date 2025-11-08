import { EllipsisVerticalIcon, PencilIcon, TrashIcon } from "@heroicons/react/24/outline";

export default function CampaignMenu({
  showMenu,
  setShowMenu,
  menuRef,
  handleRenameClick,
  handleDeleteClick,
}) {
  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setShowMenu(!showMenu)}
        className="p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300"
        title="More options"
      >
        <EllipsisVerticalIcon className="w-5 h-5 text-neutral-dark/60" />
      </button>

      {/* Dropdown menu */}
      {showMenu && (
        <div className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-lg py-1 z-10 border border-neutral-dark/10">
          <button
            onClick={handleRenameClick}
            className="w-full px-4 py-2.5 text-left text-sm text-bg-dark hover:bg-bg-dark/5 flex items-center gap-3 transition-colors duration-300"
          >
            <PencilIcon className="w-4 h-4" />
            <span>Rename</span>
          </button>
          <button
            onClick={handleDeleteClick}
            className="w-full px-4 py-2.5 text-left text-sm text-brand-red hover:bg-red-50/50 flex items-center gap-3 transition-colors duration-300"
          >
            <TrashIcon className="w-4 h-4" />
            <span>Delete</span>
          </button>
        </div>
      )}
    </div>
  );
}
