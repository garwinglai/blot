import { Guide, GuideSection, Key, Bullets, Callout } from "../components";

export default function ChatLengthGuide() {
  return (
    <Guide
      title="Chat length"
      intro="A chat remembers everything said in it. That is what makes a long conversation useful, and it is also why one chat should do one job."
    >
      <GuideSection id="one-job" title="One chat, one job">
        <p>
          A campaign, a round of ads, an analysis. Every product you tagged with{" "}
          <Key>@</Key>, every image you referenced with <Key>#</Key>, and every
          decision Blot made stays in scope for the rest of the thread.
        </p>
        <Bullets
          label="Why it matters"
          items={[
            "References stay clean. In a thread about one thing, \"build it\" and \"make that brighter\" can only mean one thing.",
            "Replies stay fast. The whole conversation goes back to the model on every turn, so a sprawling chat costs more credits and takes longer.",
            "Nothing is lost by splitting. Plans, ads, and analysis are saved on the campaign, not in the chat.",
          ]}
        />
      </GuideSection>

      <GuideSection id="nudge" title="When Blot offers a fresh one">
        <p>
          Once a thread has touched three different campaigns and run about a
          dozen messages, Blot offers to start a new chat. That is an offer, not
          a limit. Keep going in the same thread if you want to, and it still
          works.
        </p>
        <p>
          It goes on breadth, not length. A long deep dive into one campaign is
          Blot working properly and never gets nudged.
        </p>
      </GuideSection>

      <Callout>
        When you are not sure, start a new chat. It costs nothing and the work
        is already saved.
      </Callout>
    </Guide>
  );
}
