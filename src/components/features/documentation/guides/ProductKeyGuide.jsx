import { Guide, GuideSection, Callout, Shot, PanelLink } from "../components";

export default function ProductKeyGuide() {
  return (
    <Guide
      title="The @ key"
      intro="Type @ in the chat box to tag a product. Blot then works from the real record instead of a name you typed."
    >
      <GuideSection id="what" title="What it pulls in">
        <p>
          The product&apos;s photos, price, margin, description, and everything
          past campaigns learned about it. That is the difference between an ad
          built around your product and one built around a guess.
        </p>
        <Shot
          src="/docs/chat-at.jpg"
          alt="The product menu open after typing @ in the chat box"
          caption="Start typing to filter, then pick the product."
        />
      </GuideSection>

      <GuideSection id="sticky" title="It sticks">
        <p>
          A tagged product stays in focus for the rest of the conversation. You
          can say &quot;build it&quot; three messages later and Blot still knows
          what you mean.
        </p>
      </GuideSection>

      <Callout>
        Nothing to tag? <PanelLink panel="products">Add a product</PanelLink>, or
        paste a product page link and Blot will read it.
      </Callout>
    </Guide>
  );
}
