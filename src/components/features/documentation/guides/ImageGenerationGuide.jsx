import {
  Guide,
  GuideSection,
  Key,
  Bullets,
  Callout,
  GuideLink,
  PanelLink,
} from "../components";

export default function ImageGenerationGuide() {
  return (
    <Guide
      title="Image generation"
      intro="Blot makes an ad image three ways, and what you hand it decides which one you get: an image, a product, or nothing but words."
    >
      <GuideSection id="image-to-image" title="Image to image">
        <p>
          Start from a picture you already have. Reference it with <Key>#</Key>{" "}
          or drag it into chat, then say what should change. Blot keeps what is
          in the picture and rebuilds everything around it.
        </p>
        <Bullets
          label="Use it for"
          items={[
            "Rebuilding a competitor's ad with your own product in it.",
            "A new scene, background, or season for an image that already works.",
            "Small fixes: brighter, no background, different color.",
          ]}
        />
        <Bullets
          label="Best practices"
          items={[
            "One change per message. Two at once and you get neither.",
            "Quote any text exactly as it should appear on the image.",
            "The starting image sets the ceiling. A dark, cluttered photo makes a dark, cluttered ad.",
          ]}
        />
      </GuideSection>

      <GuideSection id="text-to-image" title="Text to image">
        <p>
          No reference image at all. Blot writes the brief and renders the whole
          frame from your description. This is what you get when there is nothing
          to photograph.
        </p>
        <Bullets
          label="Use it for"
          items={[
            "Software, services, and anything with no physical product.",
            "A concept or a metaphor rather than a thing on a table.",
            "A product you have not photographed yet.",
          ]}
        />
        <Bullets
          label="Best practices"
          items={[
            "Say who the ad is for and how it should feel. Skip the camera settings.",
            "It invents every time. Ask twice for the same bottle and you get two different bottles.",
            "So for a real product, generate one image you like, then work image to image from that one. That is what keeps a set of ads looking like one company.",
          ]}
        />
      </GuideSection>

      <GuideSection id="product-to-image" title="Product to image">
        <p>
          Tag the product with <Key>@</Key> and Blot builds a scene around the
          real thing. The product itself stays untouched, which is the only way
          four ads can show the same item. No product yet?{" "}
          <PanelLink panel="products">Add one here</PanelLink>.
        </p>
        <Bullets
          label="Use it for"
          items={[
            "Every ad for something real you sell.",
            "A full campaign set, where all the ads have to match.",
            "Offer and discount ads, since Blot already knows the price.",
          ]}
        />
        <Bullets
          label="Best practices"
          items={[
            "One clean product photo on a plain background. Ask Blot to strip a busy one first, then use that.",
            "Tag with @ rather than typing the name. It pulls the photos, price, and what past campaigns learned.",
            "Give it the angle, who it is for and why they would buy. Leave the scene to Blot.",
          ]}
        />
      </GuideSection>

      <Callout>
        Short instructions beat detailed ones here. See{" "}
        <GuideLink to="prompting" section="images">Prompting</GuideLink>, and{" "}
        <GuideLink to="models" section="image">AI models</GuideLink> for picking
        the model.
      </Callout>
    </Guide>
  );
}
