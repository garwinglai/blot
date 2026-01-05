"use client";

import { Button } from "@/components/ui";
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
}) {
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

      {/* Sign Out */}
      <div className="pt-8">
        <Button onClick={onLogout} variant="danger">
          Sign out
        </Button>
      </div>
    </div>
  );
}
