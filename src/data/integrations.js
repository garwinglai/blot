/**
 * Integration definitions for all supported platforms
 * Add new integrations here - UI will automatically support them
 */

export const INTEGRATIONS = {
  meta: {
    id: "meta",
    name: "Meta Ads",
    description: "Run ads, analyze campaigns and optimize spend",
    logo: "/integrations/greyscale/meta_greyscale.png",
    connectUrl: "/api/integrations/meta/connect",
    disconnectUrl: "/api/integrations/meta/disconnect",
    refreshUrl: "/api/integrations/meta/refresh-accounts",
    requiresAdAccount: true,
    // Shown BEFORE OAuth to set expectations
    preConnectInfo: {
      title: "Before you connect",
      description: "To run ads with Blot, you'll need the following:",
      requirements: [
        {
          title: "A Facebook account",
          description: "Any personal Facebook account works to get started.",
          link: "https://www.facebook.com/r.php",
          linkText: "Create Facebook account",
        },
        {
          title: "A Meta Business Suite account",
          description: "Free business account to manage your ads.",
          link: "https://business.facebook.com/overview",
          linkText: "Set up Business Suite",
        },
        {
          title: "An Ad Account with payment method",
          description: "Where your ads will be billed. You can create this after connecting.",
        },
      ],
    },
    // Shown AFTER OAuth if no ad accounts found
    setupSteps: [
      {
        title: "Go to Meta Business Suite",
        description: "Visit business.facebook.com and sign in with your Facebook account.",
        link: "https://business.facebook.com",
        linkText: "Open Meta Business Suite",
      },
      {
        title: "Create a Business Portfolio",
        description: "If you don't have one, click 'Create Account' and follow the setup wizard.",
      },
      {
        title: "Set up an Ad Account",
        description: "Go to Business Settings → Ad Accounts → Add. Create a new ad account or claim an existing one.",
      },
      {
        title: "Add a Payment Method",
        description: "In your ad account, go to Payment Settings and add a credit card or PayPal.",
      },
      {
        title: "Return here and refresh",
        description: "Once your ad account is ready, click the button below to verify the connection.",
      },
    ],
  },
  shopify: {
    id: "shopify",
    name: "Shopify",
    /**
     * ⚠️ COMING SOON AS OF 2026-09-09 — owner's call, because the connection is not
     * ready to hand to a stranger. Everything below it (connect and disconnect routes,
     * the keys flow, the hydration modal, revenue sync) is INTACT and still resolves:
     * this flag only decides which group the Settings card renders in.
     *
     * ⚠️ AN ALREADY-CONNECTED STORE KEEPS ITS CARD. groupIntegrations checks for a live
     * user_integrations row BEFORE it reads this flag, so the one account connected
     * today does not lose its disconnect button or its route into hydration. Flipping a
     * connected integration to a dead "coming soon" tile is how a user ends up unable to
     * disconnect something that is still syncing.
     */
    comingSoon: true,
    description: "Sync revenue, orders, and store analytics",
    logo: "/integrations/greyscale/shopify_greyscale.png",
    connectUrl: "/api/integrations/shopify/connect",
    disconnectUrl: "/api/integrations/shopify/disconnect",
    requiresAdAccount: false,
    preConnectInfo: {
      title: "Connect your Shopify store",
      // Not rendered on the Shopify path — ShopifyKeysFlow writes its own intro,
      // because the walkthrough has to be the first thing on screen. Kept honest
      // anyway so it does not mislead whoever renders it next.
      description: "Make a key in Shopify, then paste it here.",
      requirements: [
        {
          title: "A Shopify store",
          description: "Your myshopify.com store URL",
        },
      ],
      requiresShopUrl: true,
    },
  },
  canva: {
    id: "canva",
    name: "Canva",
    description: "Import designs, templates, and brand assets",
    logo: "/integrations/greyscale/canva_greyscale.png",
    connectUrl: "/api/integrations/canva/connect",
    disconnectUrl: "/api/integrations/canva/disconnect",
    requiresAdAccount: false,
  },
  instagram: {
    id: "instagram",
    name: "Instagram",
    // Hidden from the Settings integrations UI for MVP — the only thing it fed
    // was the Research panel's Instagram view, which is disconnected. The OAuth
    // routes and identity code stay intact so it can be re-enabled later by
    // flipping this flag.
    hidden: true,
    description: "Connect your account to read posts and insights",
    logo: "/integrations/greyscale/instagram_greyscale.svg",
    connectUrl: "/api/integrations/instagram/connect",
    disconnectUrl: "/api/integrations/instagram/disconnect",
    requiresAdAccount: false,
    preConnectInfo: {
      title: "Before you connect",
      description: "To connect Instagram, you'll need the following:",
      requirements: [
        {
          title: "An Instagram business or creator account",
          description: "Personal accounts can't connect. Switch in the Instagram app under Settings.",
          link: "https://help.instagram.com/502981923235522",
          linkText: "How to switch account type",
        },
        {
          title: "A linked Facebook Page",
          description: "Your Instagram account must be linked to a Facebook Page you manage.",
          link: "https://www.facebook.com/business/help/connect-instagram-to-page",
          linkText: "Link Instagram to a Page",
        },
      ],
    },
  },
  google: {
    id: "google",
    name: "Google Ads",
    description: "Track performance and conversions",
    logo: "/integrations/greyscale/google_greyscale.png",
    comingSoon: true,
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    description: "Organic posts and ad campaigns",
    logo: "/integrations/greyscale/linkedin_greyscale.png",
    comingSoon: true,
  },
  twitter: {
    id: "twitter",
    name: "X",
    description: "Organic posts and engagement",
    logo: "/integrations/greyscale/twitter_greyscale.png",
    comingSoon: true,
  },
  figma: {
    id: "figma",
    name: "Figma",
    description: "Extract colors, typography, and brand insights",
    logo: "/integrations/greyscale/figma_greyscale.png",
    comingSoon: true,
  },
};

/**
 * Get integration status from user data
 */
export function getIntegrationStatus(integration, userIntegration) {
  if (!userIntegration) return "disconnected";
  if (userIntegration.metadata?.needs_reconnection) return "needs_reconnection";
  if (integration.requiresAdAccount && userIntegration.metadata?.setup_required) {
    // Distinguish between needing to create an account vs selecting one
    if (userIntegration.metadata?.needs_account_selection) {
      return "select_account";
    }
    return "setup_required";
  }
  return "connected";
}

/**
 * Get all integrations grouped by status
 */
export function groupIntegrations(userIntegrations = []) {
  const connected = [];
  const available = [];
  const comingSoon = [];

  Object.values(INTEGRATIONS).forEach((integration) => {
    // Hidden integrations are kept in the registry (so their code/routes still
    // resolve) but never surface in the Settings UI.
    if (integration.hidden) return;

    /**
     * ⚠️ READ THE USER'S OWN CONNECTIONS BEFORE THE comingSoon FLAG, not after.
     *
     * Shopify was flipped to coming soon on 2026-09-09 while one account already had a
     * live connection. The early return used to fire first, which would have moved that
     * account's card into the dead "coming soon" group — no disconnect button, no way
     * back into hydration, for something still syncing revenue in the background.
     *
     * An integration someone is already using is never "coming soon" TO THEM. The flag
     * closes the front door; it does not evict the people inside.
     */
    const userInt = userIntegrations.find((u) => u.platform === integration.id);
    if (integration.comingSoon && !userInt) {
      comingSoon.push({ ...integration, status: "coming_soon" });
      return;
    }

    const status = getIntegrationStatus(integration, userInt);

    // Connected includes: fully connected, needs account selection, or needs setup
    // (these all have a userIntegration record)
    if (status === "connected" || status === "select_account" || status === "setup_required" || status === "needs_reconnection") {
      connected.push({ ...integration, status, userIntegration: userInt });
    } else {
      available.push({ ...integration, status, userIntegration: userInt });
    }
  });

  return { connected, available, comingSoon };
}
