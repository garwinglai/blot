import ToolShell from "@/components/features/tools/ToolShell";

/**
 * ⚠️ FORCE-DARK, SAME AS THE LANDING PAGE, /start AND /signup, AND FOR THE SAME
 * REASON. These are marketing surfaces: the dark page is the brand's first
 * impression, and a returning customer's saved platform theme must not change
 * what a stranger sees. The script runs before first paint so the page never
 * flashes light and repaints, and it lives here rather than in the root layout,
 * which is shared with /auth, /blog and /admin.
 *
 * ⚠️ IT IS A LAYOUT, NOT A PER-PAGE SCRIPT, so a client-side navigation between
 * /tools and /tools/ad cannot land on a half-themed page.
 */
const forceDarkScript = `document.documentElement.classList.add('dark');`;

export const metadata = {
  title: "Free AI tools for Meta advertisers | Blot",
  description:
    "Three free tools from Blot: analyze your landing page, analyze an ad, analyze a Meta campaign. Real analysis, one free run each.",
};

export default function ToolsLayout({ children }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      <ToolShell>{children}</ToolShell>
    </>
  );
}
