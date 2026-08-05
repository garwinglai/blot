import { Guide, GuideSection, Callout, PanelLink } from "../components";

export default function ShopifyGuide() {
  return (
    <Guide
      title="Shopify"
      intro="Optional, and the fastest way to give Blot accurate numbers to plan with."
    >
      <GuideSection id="connect" title="Connecting">
        <p>
          Open <PanelLink panel="settings" tab="integrations">Integrations</PanelLink>,
          connect Shopify, and enter your store URL. Approve the install and your
          catalog comes across.
        </p>
      </GuideSection>

      <GuideSection id="expect" title="What to expect">
        <p>
          Your products arrive with prices, images, and descriptions already
          filled in, so there is nothing to type. Order data comes with them,
          which is what lets Blot see what customers really spend rather than
          what one item costs.
        </p>
        <p>
          Check the margin on anything you plan to advertise. Shopify knows your
          price but not always your cost, and margin is what decides whether a
          sale is worth what it took to get.
        </p>
      </GuideSection>

      <Callout>
        No Shopify? Add products by hand in the{" "}
        <PanelLink panel="products">Products panel</PanelLink>, or paste a
        product page link in chat.
      </Callout>
    </Guide>
  );
}
