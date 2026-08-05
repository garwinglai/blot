import {
  Guide,
  GuideSection,
  Key,
  Steps,
  Bullets,
  Callout,
  Shot,
  Clip,
  GuideLink,
  PanelLink,
} from "../components";

export default function AdsGuide() {
  return (
    <Guide
      title="Create ads"
      intro="Make ads one at a time in chat, let Blot build a full set while it creates a campaign, or rebuild an ad you already like."
    >
      <GuideSection id="chat" title="Generate individual ads">
        <p>
          Say what you want and tag the product with <Key>@</Key> so Blot can
          see it. No product yet?{" "}
          <PanelLink panel="products">Add one here</PanelLink>.
        </p>
        <Shot
          src="/docs/gen-ad-chat.jpg"
          alt="Asking Blot to generate a 50% off ad with a product tagged by the @ key"
          caption="@ pulls in the real product, its photos, and its price."
        />
      </GuideSection>

      <GuideSection id="campaign" title="One shot campaign ads">
        <p>
          Blot creates every ad in one pass when it builds a{" "}
          <GuideLink to="campaign">campaign</GuideLink>. Give it a tagged
          product, reference images, or your own finished ads, and it works from
          those instead of inventing them.
        </p>
      </GuideSection>

      <GuideSection id="copy" title="Replicate competitor ads">
        <Steps
          items={[
            <>Reference the ad to copy with <Key>#</Key>, or drag the image into the chat.</>,
            <>Tag your product with <Key>@</Key>.</>,
            "Say to rebuild it with your product. Blot copies the layout and feel, never the text or logos.",
          ]}
        />
        <Shot
          src="/docs/replicate-chat.jpg"
          alt="Referencing an ad image with # and tagging a product with @ in one message"
          caption="One message: the ad to copy, and the product to put in it."
        />
        <p>
          For a competitor&apos;s ad, find it in{" "}
          <GuideLink to="research">Competitor research</GuideLink> and drag it
          across, or upload it to your{" "}
          <PanelLink panel="assets">assets</PanelLink> first.
        </p>
      </GuideSection>

      <GuideSection id="formats" title="Ad formats">
        <Bullets
          label="Static image"
          items={[
            "Share one clean product photo, on a white or empty background.",
            "Ask Blot to strip the background if your photo has a busy one, then use that.",
            "Then just say what you want: a 50% off ad, a version of a competitor's ad, a fresh scene.",
          ]}
        />
        <Shot
          sources={[
            "/docs/ad-example-1.jpg",
            "/docs/ad-example-2.jpg",
            "/docs/ad-example-3.jpg",
            "/docs/ad-example-4.jpg",
          ]}
          alt="Four finished ads Blot generated, each with its headline rendered into the image"
          caption="All four built from the same product photo, headlines and all."
        />
        <Bullets
          label="Video"
          items={[
            "Blot adds motion to a still image. It cannot film new footage or edit a clip you already have.",
            "So pick the image first, then say how it should move.",
          ]}
        />
        <Clip
          sources={["/docs/video-motion.mp4", "/docs/video-reel.mp4"]}
          caption="Two stills turned into motion, both generated for campaigns."
        />
        <Bullets label="UGC" items={["Coming soon."]} />
      </GuideSection>

      <Callout>
        Every ad stays a draft until you launch a campaign with it.
      </Callout>
    </Guide>
  );
}
