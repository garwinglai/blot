import { Guide, GuideSection, Key, Steps, Callout, Shot, GuideLink, PanelLink } from "../components";

export default function CampaignGuide() {
  return (
    <Guide
      title="Create a campaign"
      intro="Ask once and Blot builds the whole thing: the strategy, the audiences, the budget, and every ad."
    >
      <GuideSection id="setup" title="Setup">
        <p>Blot works without these, but the plan is sharper with them.</p>
        <Steps
          items={[
            <>Your <GuideLink to="brand-kit">Brand Kit</GuideLink>, so the ads sound like you.</>,
            <>Your <PanelLink panel="products">price and margin</PanelLink>, so Blot knows what a sale is worth.</>,
            <>Your <GuideLink to="meta">Meta account</GuideLink>, so the campaign has somewhere to go.</>,
            <><GuideLink to="shopify">Shopify</GuideLink>, if you have it, for real order data.</>,
          ]}
        />
      </GuideSection>

      <GuideSection id="create" title="Create campaign">
        <p>
          Tag the product with <Key>@</Key> and say what you want.
        </p>
        <Shot
          src="/docs/campaign-chat.jpg"
          alt="Asking Blot in chat to create a campaign for a tagged product"
          caption="Add your budget and goal if you know them. Blot asks if you don't."
        />
        <Steps
          items={[
            "Blot asks anything it still needs.",
            "It pulls your brand, your product, and industry benchmarks.",
            "You get a plan with the budget, audiences, and ads.",
            "You approve. Everything goes to Meta as a paused draft, so nothing spends.",
            "Meta reviews the ads, usually within a day. Blot tells you when they clear.",
            "Say go live and Blot turns them on.",
          ]}
        />
        <Shot
          src="/docs/plan-campaign.jpg"
          alt="A generated campaign plan showing the product, objective and budget"
          caption="The plan: what Blot decided, and why."
        />
        <Shot
          src="/docs/plan-ads.jpg"
          alt="The Ads step of a plan showing the image, destination, headline and primary text beside a live preview"
          caption="Every ad built: image, headline, body copy, and the call to action, next to a preview of how it will run."
        />
      </GuideSection>

      <GuideSection id="edit" title="Edit campaign">
        <p>
          Blot picks the budget, angles, hooks, copy, and structure, and explains
          each one. Change any field directly, or just say what you want
          different. Blot says so when it disagrees, then does it your way.
        </p>
      </GuideSection>

      <Callout>
        Already have ads you like? Upload them and say to use them. Blot builds
        around your images instead of generating new ones.
      </Callout>
    </Guide>
  );
}
