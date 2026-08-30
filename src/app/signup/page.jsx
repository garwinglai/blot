import { Suspense } from "react";
import { SignupPage } from "@/components/features/signup";

export const metadata = {
  title: "Start for free | Blot",
  description:
    "Create your Blot account and get a free brand and landing page audit.",
};

// Same force-dark script the landing page runs, and for the same reason: this is
// a marketing surface, so a returning user's saved platform theme must not change
// what a stranger sees. See app/page.jsx for the full note.
const forceDarkScript = `document.documentElement.classList.add('dark');`;

export default function Signup() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      {/* SignupForm reads `next` from the URL, which needs a boundary. */}
      <Suspense>
        <SignupPage />
      </Suspense>
    </>
  );
}
