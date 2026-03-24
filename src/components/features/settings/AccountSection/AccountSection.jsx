"use client";

import { useState } from "react";
import { Button, Modal } from "@/components/ui";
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

  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Hey, it's you!</h2>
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
        onClose={() => setShowDeleteModal(false)}
        title="Delete account"
      >
        <p className="text-sm text-slate mb-6">
          This will permanently delete your account and all associated data. This action cannot be undone.
        </p>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteLoading}
            onClick={async () => {
              await onDeleteAccount();
              setShowDeleteModal(false);
            }}
          >
            Delete account
          </Button>
        </div>
      </Modal>
    </div>
  );
}
