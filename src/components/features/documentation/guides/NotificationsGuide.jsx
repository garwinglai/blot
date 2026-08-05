import { Guide, GuideSection, Steps, Callout, GuideLink, PanelLink } from "../components";

export default function NotificationsGuide() {
  return (
    <Guide
      title="What Blot tells you"
      intro="Blot stays quiet by design. It only speaks up for things that cost you money or block your ads."
    >
      <GuideSection id="where" title="Where they show up">
        <p>
          In the app on the bell at the bottom left, and by email for the
          categories you leave switched on.
        </p>
      </GuideSection>

      <GuideSection id="types" title="What it will tell you">
        <Steps
          items={[
            "Account problems. Your Meta connection expired or the ad account is restricted. Nothing runs until you fix these.",
            "Ad rejections. Meta reviewed an ad and turned it down, so that ad is not delivering.",
            "Ads approved. Meta cleared your drafts and they are ready to go live.",
            "Campaign health. A campaign stopped spending, or it is spending without converting.",
            "Action recommendations. Budget, creative, and targeting suggestions from an analysis you ran.",
          ]}
        />
      </GuideSection>

      <GuideSection id="quiet" title="What it will not do">
        <p>
          It will not ping you about every metric wobble, and it will not act on
          a notification. Notifications point at something. What to do about it
          stays your call, after an{" "}
          <GuideLink to="analyze">analysis</GuideLink> you asked for.
        </p>
      </GuideSection>

      <GuideSection id="settings" title="Turning them off">
        <p>
          Open <PanelLink panel="settings" tab="notifications">Notifications</PanelLink>{" "}
          and switch off any email category. In-app notifications stay, so
          nothing important goes missing.
        </p>
      </GuideSection>

      <Callout>
        Account problems and ad rejections are the two worth keeping on. Both
        mean your ads have stopped.
      </Callout>
    </Guide>
  );
}
