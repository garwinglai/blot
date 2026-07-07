import { Guide, GuideSection, Steps, Callout } from "../components";

export default function MetaIntegrationGuide() {
  return (
    <Guide
      title="Connect Meta"
      intro="Blot plans and generates everything on its own, but to actually run ads on Facebook and Instagram it needs to connect to your Meta account. This is a one-time setup."
    >
      <GuideSection title="How to connect">
        <Steps
          items={[
            "Go to Settings, then Integrations.",
            "Click Connect Meta and sign in with the account that manages your ads.",
            "Approve the ad account, Facebook Page, and Instagram account you advertise from.",
            "Pick the ad account Blot should use if you manage more than one.",
          ]}
        />
      </GuideSection>

      <GuideSection title="Add your pixel">
        <p>
          The Meta pixel is the piece of code on your website that reports what
          happens after a click — page views, add-to-carts, purchases. Without it,
          Blot is flying blind and can't optimize toward real sales. During setup
          Blot checks whether your pixel is firing and tells you if something's off.
        </p>
      </GuideSection>

      <GuideSection title="What Blot can and can't do once connected">
        <p>
          Connected, Blot can build campaigns in your account, push them to drafts,
          and read performance back for analysis. It still never launches, changes a
          budget, or turns anything off without you approving it first. The
          connection gives Blot hands, not autonomy.
        </p>
      </GuideSection>

      <Callout>
        Seeing a permissions error? It's almost always a missing role on the ad
        account or Page. Make sure the account you connect with has admin access to
        both, then reconnect.
      </Callout>
    </Guide>
  );
}
