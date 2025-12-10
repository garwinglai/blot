"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { SideNavLayout } from "@/components/features/platform";
import { createClient } from "@/services/database/client";

function GoogleIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function SettingsField({ label, children }) {
  return (
    <div className="mb-2">
      <label className="block text-xs text-slate mb-1">{label}</label>
      <div className="bg-silver/30 rounded-md px-4 py-2 text-graphite">{children}</div>
    </div>
  );
}

function AccountSectionOAuth({ name, email }) {
  return (
    <div className="space-y-0">
      <div className="w-64">
        <SettingsField label="Name">
          <p className="text-slate">{name || "—"}</p>
        </SettingsField>
      </div>

      <div className="w-64">
        <SettingsField label="Email">
          <p className="text-slate">{email}</p>
        </SettingsField>
      </div>

      <div className="w-40">
        <SettingsField label="Sign in method">
          <div className="flex items-center gap-2">
            <GoogleIcon className="w-5 h-5" />
            <span className="text-slate">Google</span>
          </div>
        </SettingsField>
      </div>
    </div>
  );
}

function AccountSectionEmail({ email, onResetPassword, resetStatus }) {
  return (
    <div className="space-y-0">
      <div className="w-64">
        <SettingsField label="Email">
          <p className="text-slate">{email}</p>
        </SettingsField>
      </div>

      <div className="w-64">
        <SettingsField label="Password">
          <p className="text-slate tracking-widest">••••••••</p>
        </SettingsField>
      </div>

      {/* Reset password action - outside the tile */}
      <div className="pt-1">
        {resetStatus === "sent" ? (
          <p className="text-sm text-slate">Reset link sent to your email</p>
        ) : resetStatus === "error" ? (
          <p className="text-sm text-red-500">Failed to send reset link</p>
        ) : (
          <button
            onClick={onResetPassword}
            disabled={resetStatus === "loading"}
            className="text-sm text-apricot hover:underline disabled:opacity-50"
          >
            {resetStatus === "loading" ? "Sending..." : "Reset password"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState("account");
  const [resetStatus, setResetStatus] = useState(null); // null | "loading" | "sent" | "error"
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Fetch user data on mount
  useEffect(() => {
    const fetchUser = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
      setLoading(false);
    };
    fetchUser();
  }, []);

  // Determine if user signed in via OAuth (Google) or Email/Password
  const isOAuthUser = user?.app_metadata?.provider === "google" ||
    user?.identities?.some(id => id.provider === "google");

  // Get user's display name from metadata
  const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || null;

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const handleResetPassword = async () => {
    setResetStatus("loading");
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user?.email) {
        setResetStatus("error");
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
      });

      if (error) {
        console.error("Password reset error:", error);
        setResetStatus("error");
      } else {
        setResetStatus("sent");
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      setResetStatus("error");
    }
  };

  const navItems = [
    { label: "Account", section: "account", onClick: () => setActiveSection("account") },
    { label: "Integrations", section: "integrations", onClick: () => setActiveSection("integrations") },
    { label: "Billing", section: "billing", onClick: () => setActiveSection("billing") },
    { label: "Team", section: "team", comingSoon: true },
  ];

  return (
    <SideNavLayout navItems={navItems} title="Settings" activeSection={activeSection}>
      {activeSection === "account" && (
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
              onResetPassword={handleResetPassword}
              resetStatus={resetStatus}
            />
          )}

          {/* Sign Out */}
          <div className="pt-8">
            <button
              onClick={handleLogout}
              className="px-4 py-2 rounded-md bg-apricot text-paper hover:bg-apricot/80 transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      )}

      {activeSection === "integrations" && (
        <div>
          <p className="text-slate">Connect your favorite tools and services.</p>
        </div>
      )}

      {activeSection === "billing" && (
        <div>
          <h2 className="text-lg font-medium text-ink">Your tab? Zero.</h2>
          <p className="text-sm text-slate mb-4">Early bird perks</p>

          {/* Current Plan */}
          <div className="w-48">
            <SettingsField label="Current plan">
              <div className="flex items-center gap-2">
                <span className="text-slate">Early Access</span>
                <span className="bg-grape/70 text-paper text-xs px-2 py-0.5 rounded-md">Free</span>
              </div>
            </SettingsField>
          </div>

          {/* Payment Details - greyed out */}
          <div className="opacity-40 mt-6">
            <p className="text-xs text-slate mb-2 uppercase tracking-wide">Payment details</p>

            <div className="w-64">
              <SettingsField label="Card number">
                <p className="text-silver">—</p>
              </SettingsField>
            </div>

            <div className="w-64 flex gap-2">
              <div className="flex-1">
                <SettingsField label="Expiration">
                  <p className="text-silver">—</p>
                </SettingsField>
              </div>
              <div className="w-20">
                <SettingsField label="CVV">
                  <p className="text-silver">—</p>
                </SettingsField>
              </div>
            </div>

            <div className="w-28">
              <SettingsField label="Billing ZIP">
                <p className="text-silver">—</p>
              </SettingsField>
            </div>
          </div>

          {/* Friendly note */}
          <div className="text-sm text-slate mt-10 space-y-4">
            <p>You're on Early Access — completely free while we're building this phase.</p>
            <p>And you'll always have special perks for being an early adopter (we'll share more on that in the future).</p>
          </div>
        </div>
      )}
    </SideNavLayout>
  );
}
