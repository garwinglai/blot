import localFont from "next/font/local";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/react";
import { MetaPixel } from "@/components/features/analytics/MetaPixel";
import { Suspense } from "react";
import AttributionCapture from "@/components/features/analytics/AttributionCapture";
import ReferralCapture from "@/components/features/billing/ReferralCapture";
import "./globals.css";

const gtWalsheim = localFont({
  src: [
    {
      path: "../../public/fonts/GT-Walsheim-Light.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../../public/fonts/GT-Walsheim-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/GT-Walsheim-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../public/fonts/GT-Walsheim-Bold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../public/fonts/GT-Walsheim-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-gt-walsheim",
  display: "swap",
});

export const metadata = {
  metadataBase: new URL("https://www.blot.dev"),
  title: "Blot",
  description: "AI Marketing Assistant App | Blot",
  openGraph: {
    title: "Blot",
    description: "AI Marketing Assistant App | Blot",
    url: "https://www.blot.dev",
    siteName: "Blot",
    type: "website",
    // The share-card image is generated at src/app/opengraph-image.js
    // (1200x630, branded). Next injects og:image automatically.
  },
  twitter: {
    card: "summary_large_image",
    title: "Blot",
    description: "AI Marketing Assistant App | Blot",
    // Image comes from src/app/twitter-image.js automatically.
  },
  icons: {
    icon: [
      {
        url: "/favicon/light.png",
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: "/favicon/dark.png",
        media: "(prefers-color-scheme: light)",
      },
    ],
    shortcut: "/favicon/dark.png",
    apple: "/favicon/dark.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="facebook-domain-verification" content="28knlvfq4wyfa76udn85423gqgqh1f" />
      </head>
      <body className={`${gtWalsheim.variable} font-sans flex flex-col max-h-screen`}>
        <MetaPixel />
        {/* Our own record of where a visitor came from, so a signup can be
            checked against what Meta claims. Suspense because useSearchParams
            needs it; this must never be able to block a page. */}
        <Suspense fallback={null}>
          <AttributionCapture />
        </Suspense>
        {/* Facebook JS SDK. This is the Meta ad-account connect flow (FB.login
            for embedded signup), not advertising measurement, so it is not
            covered by the pixel's opt-out. */}
        <Script
          id="facebook-jssdk-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.fbAsyncInit = function() {
                FB.init({
                  appId: '${process.env.NEXT_PUBLIC_META_APP_ID || ""}',
                  cookie: true,
                  xfbml: false,
                  version: 'v22.0'
                });
              };
            `,
          }}
        />
        <Script
          id="facebook-jssdk"
          src="https://connect.facebook.net/en_US/sdk.js"
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
        <main className="h-screen">{children}</main>
        <ReferralCapture />
        <Analytics />
      </body>
    </html>
  );
}
