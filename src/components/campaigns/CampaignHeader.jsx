import CampaignMenu from "./CampaignMenu";

export default function CampaignHeader({
  campaign,
  isEditingTitle,
  editedTitle,
  setEditedTitle,
  isRenaming,
  titleInputRef,
  handleTitleKeyDown,
  handleSaveTitle,
  handleCancelEdit,
  showMenu,
  setShowMenu,
  menuRef,
  handleRenameClick,
  handleDeleteClick,
}) {
  return (
    <div className="mb-16 flex items-start justify-between gap-6">
      <div className="flex-1">
        {isEditingTitle ? (
          <div className="flex flex-col gap-4">
            <input
              ref={titleInputRef}
              type="text"
              value={editedTitle}
              onChange={(e) => setEditedTitle(e.target.value)}
              onKeyDown={handleTitleKeyDown}
              className="text-3xl font-light text-bg-dark border-b border-neutral-dark/20 focus:outline-none focus:border-bg-dark bg-transparent pb-2 transition-colors duration-300"
              disabled={isRenaming}
              placeholder="Enter campaign name"
            />
            <div className="flex items-center gap-2">
              <button
                onClick={handleSaveTitle}
                disabled={!editedTitle.trim() || isRenaming}
                className="px-5 py-2 bg-bg-dark text-white text-sm rounded-full hover:bg-bg-dark/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isRenaming ? "Saving..." : "Save"}
              </button>
              <button
                onClick={handleCancelEdit}
                disabled={isRenaming}
                className="px-5 py-2 text-neutral-dark text-sm hover:text-bg-dark transition-colors duration-300 disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <h1 className="text-3xl font-bold text-bg-dark tracking-tight">
            {campaign.title}
          </h1>
        )}
      </div>

      {/* Three-dot menu */}
      {!isEditingTitle && (
        <CampaignMenu
          showMenu={showMenu}
          setShowMenu={setShowMenu}
          menuRef={menuRef}
          handleRenameClick={handleRenameClick}
          handleDeleteClick={handleDeleteClick}
        />
      )}
    </div>
  );
}
