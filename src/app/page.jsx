import { Suspense } from "react";
import { LandingPageV2 } from "@/components/features/landing-v2";

// ⚠️ The landing page is always dark, and unlike the platform it is not a
// preference. The platform reads `localStorage['blot-theme']` and lets a person
// opt out to light; marketing has no such switch, because the dark page IS the
// brand's first impression and a returning user's saved preference should not
// change what a stranger sees.
//
// Same mechanism as the platform's themeScript (see (platform)/layout.jsx): an
// inline script that adds `.dark` to <html> BEFORE first paint, so the page
// never flashes light and repaints. It has to run here rather than in the root
// layout, which is shared with /auth, /blog and /admin.
//
// `:root.dark` also carries `color-scheme: dark`, which is what stops the
// browser painting a white canvas behind an overscroll bounce.
//
// ⚠️ LandingPageV2 re-asserts this on mount — a client-side navigation back from
// the platform does not re-run this script, so a user who set the platform to
// light would otherwise land on a light marketing page.
const forceDarkScript = `document.documentElement.classList.add('dark');`;

export default function Home() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      <Suspense>
        <LandingPageV2 />
      </Suspense>
    </>
  );
}
