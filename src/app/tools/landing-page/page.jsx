import ToolPageBody from "@/components/features/tools/ToolPageBody";
import LandingPageForm from "@/components/features/tools/LandingPageForm";

export const metadata = {
  // ⚠️ THE TITLE LEADS WITH "Free", THE H1 DOES NOT. This is what shows in a
  // search result and a shared link, where the offer has to survive being read
  // out of context. On the page itself the visitor already knows it is free —
  // repeating it above the form is the pitch talking over the product.
  title: "Free landing page analyzer | Blot",
  description:
    "Blot reads the product or service landing page your ads point at, across phone and desktop, and tells you what is costing you sales.",
};

export default function LandingPageToolPage() {
  return (
    <ToolPageBody
      toolKey="landing_page"
      /**
       * ⚠️ "product or service", NOT "product". Half the people this is built for
       * sell a service — see the avatar in CLAUDE.md, which is explicit that the
       * ICP is product AND service — and a headline naming only products tells a
       * plumber, a clinic or an agency that this tool is not for them.
       *
       * ⚠️ IT NAMES WHICH PAGE ON PURPOSE. Pointing this at a homepage is the main
       * way to get a read that feels generic, because a homepage has no single
       * offer for the analysis to judge the page against. Saying so in the h1
       * costs nothing and heads off the most common disappointment.
       */
      heading="Analyze your product or service landing page"
      promise="Blot reads it on a phone and a desktop and tells you what is costing you sales. Point it at the page your ads land on, not your homepage."
    >
      <LandingPageForm />
    </ToolPageBody>
  );
}
