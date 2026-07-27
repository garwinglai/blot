"use client";

import { useState } from "react";
import { Button, Modal, Toggle } from "@/components/ui";
import { useTheme } from "@/contexts/ThemeContext";
import AccountSectionOAuth from "./AccountSectionOAuth";
import AccountSectionEmail from "./AccountSectionEmail";

export default function AccountSection({
  user,
  loading,
  isOAuthUser,
  userName,
  onResetPassword,
  resetStatus,
  onLogout,
  onDeleteAccount,
  deleteLoading,
}) {
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const { isDark, mounted, setDark } = useTheme();

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-medium text-ink">Hey, it's you!</h2>
        {/* Appearance — moved out of the sidebar. Toggles light/dark. */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm text-slate">Dark mode</span>
          <Toggle
            checked={mounted && isDark}
            onChange={(next) => setDark(next)}
            label="Toggle dark mode"
          />
        </div>
      </div>
      <p className="text-sm text-slate mb-4">Your account at a glance</p>

      {loading ? (
        <p className="text-slate">Loading...</p>
      ) : isOAuthUser ? (
        <AccountSectionOAuth name={userName} email={user?.email} />
      ) : (
        <AccountSectionEmail
          email={user?.email}
          onResetPassword={onResetPassword}
          resetStatus={resetStatus}
        />
      )}

      <div className="pt-8 flex items-center gap-4">
        <Button onClick={onLogout} variant="danger">
          Sign out
        </Button>
        <button
          onClick={() => setShowDeleteModal(true)}
          className="text-sm text-ink hover:text-apricot transition-colors"
        >
          Delete account
        </button>
      </div>

      <Modal
        isOpen={showDeleteModal}
        onClose={deleteLoading ? () => {} : () => setShowDeleteModal(false)}
        title="Delete account"
      >
        <p className="text-sm text-slate mb-6">
          This will permanently delete your account and all associated data. This action cannot be undone.
        </p>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => setShowDeleteModal(false)} disabled={deleteLoading}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteLoading}
            onClick={onDeleteAccount}
          >
            Delete account
          </Button>
        </div>
      </Modal>
    </div>
  );
}
