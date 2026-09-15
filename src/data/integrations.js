/** Integration definitions for all supported platforms. Add new ones here; the UI picks them up automatically. */

import { defaultAdAccountRow, needsDefaultAccount } from "@/lib/ads/meta/defaultAdAccount";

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
    // ⚠️ No preConnectInfo, on purpose. The owner already runs Meta ads, so Connect
    // opens the Facebook window straight away rather than a setup checklist first.
    // No ad account at all is handled after connecting, by setupSteps below.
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
     * ⚠️ Shopify is not ready to hand to a stranger yet. Everything behind it
     * (connect and disconnect routes, the keys flow, the hydration modal, revenue
     * sync) stays intact; this flag only decides which group the Settings card
     * renders in.
     *
     * ⚠️ An already-connected store keeps its card. groupIntegrations checks for a
     * live user_integrations row before it reads this flag, so a connected account
     * never loses its disconnect button or its route into hydration.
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

export function getIntegrationStatus(integration, userIntegration) {
  if (!userIntegration) return "disconnected";
  if (userIntegration.metadata?.needs_reconnection) return "needs_reconnection";
  if (integration.requiresAdAccount && userIntegration.metadata?.setup_required) {
    if (userIntegration.metadata?.needs_account_selection) {
      return "select_account";
    }
    return "setup_required";
  }
  return "connected";
}

export function groupIntegrations(userIntegrations = []) {
  const connected = [];
  const available = [];
  const comingSoon = [];

  Object.values(INTEGRATIONS).forEach((integration) => {
    // Hidden integrations are kept in the registry (so their code/routes still
    // resolve) but never surface in the Settings UI.
    if (integration.hidden) return;

    /**
     * ⚠️ Check the user's own connection before the comingSoon flag, not after. An
     * integration someone is already using is never "coming soon" to them: the flag
     * closes the front door, it does not evict the people inside.
     */
    const ownRows = userIntegrations.filter((u) => u.platform === integration.id);
    /**
     * ⚠️ Meta has one row per ad account, so "the first row" was an arbitrary account
     * and the card could show another business's pixel. The card shows the default.
     */
    const userInt = integration.id === "meta"
      ? defaultAdAccountRow(ownRows) || ownRows[0]
      : ownRows[0];
    if (integration.comingSoon && !userInt) {
      comingSoon.push({ ...integration, status: "coming_soon" });
      return;
    }

    let status = getIntegrationStatus(integration, userInt);
    // Several accounts and none marked default: ask, rather than let the oldest win.
    if (status === "connected" && integration.id === "meta" && needsDefaultAccount(ownRows)) {
      status = "select_account";
    }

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
