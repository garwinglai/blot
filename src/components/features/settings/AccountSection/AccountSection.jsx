"use client";

import { useState } from "react";
import { Button, Toggle, SkeletonBar } from "@/components/ui";
import { useTheme } from "@/contexts/ThemeContext";
import AccountSectionOAuth from "./AccountSectionOAuth";
import AccountSectionEmail from "./AccountSectionEmail";
import DeleteAccountModal from "./DeleteAccountModal";

export default function AccountSection({
  user,
  loading,
  isOAuthUser,
  userName,
  onResetPassword,
  resetStatus,
  onLogout,
  logoutLoading,
  onDeleteAccount,
  deleteLoading,
  onGoToBilling,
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
        // Bars where the email and the name will be, so the block below does not
        // jump when they land. The heading, the theme switch and the buttons
        // underneath never waited on the session and still do not.
        <div className="space-y-2.5" role="status" aria-label="Loading account">
          <SkeletonBar className="h-3 w-16" />
          <SkeletonBar className="h-4 w-56" />
        </div>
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
        <Button onClick={onLogout} variant="danger" loading={logoutLoading}>
          {logoutLoading ? "Signing out" : "Sign out"}
        </Button>
        <button
          onClick={() => setShowDeleteModal(true)}
          disabled={logoutLoading}
          className="text-sm text-ink hover:text-apricot transition-colors disabled:text-ink/40 disabled:hover:text-ink/40"
        >
          Delete account
        </button>
      </div>

      <DeleteAccountModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={onDeleteAccount}
        loading={deleteLoading}
        onGoToBilling={() => {
          setShowDeleteModal(false);
          onGoToBilling?.();
        }}
      />
    </div>
  );
}
