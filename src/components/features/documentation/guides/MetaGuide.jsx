import { Guide, GuideSection, Steps, Callout, Shot, PanelLink } from "../components";

export default function MetaGuide() {
  return (
    <Guide
      title="Meta"
      intro="Required to run ads. Blot plans and builds without it, but it needs your ad account to launch anything."
    >
      <GuideSection id="need" title="What you need">
        <Steps
          items={[
            "A Facebook account.",
            "A Meta Business Suite account at business.facebook.com.",
            "An ad account with a payment method. Meta bills your ad spend to that card, never Blot.",
          ]}
        />
      </GuideSection>

      <GuideSection id="connect" title="Connecting">
        <p>
          Open <PanelLink panel="settings" tab="integrations">Integrations</PanelLink>{" "}
          and connect Meta Ads. Approve the ad account, the Page, and the
          Instagram account you advertise from, then pick your pixel.
        </p>
        <Shot
          src="/docs/integrations.jpg"
          alt="The Integrations tab in Settings"
          caption="Each card shows its status and when it last synced."
        />
      </GuideSection>

      <GuideSection id="expect" title="What to expect">
        <p>
          Blot can then build campaigns in your account, push them as paused
          drafts, and read performance back. It still changes nothing without
          your approval.
        </p>
        <p>
          Your pixel is the code on your site that reports sales back to Meta.
          Blot checks it before every launch and tells you if it has gone quiet.
        </p>
      </GuideSection>

      <Callout>
        Permissions error? You need admin access on both the ad account and the
        Page, then reconnect.
      </Callout>
    </Guide>
  );
}
