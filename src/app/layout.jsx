import localFont from "next/font/local";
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
  title: "Blot",
  description: "AI Marketing Assistant App | Blot",
  icons: {
    icon: [
      {
        url: "/favicon-light.png",
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: "/favicon-dark.png",
        media: "(prefers-color-scheme: light)",
      },
    ],
    shortcut: "/favicon-dark.png",
    apple: "/favicon-dark.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <meta
          name="facebook-domain-verification"
          content="28knlvfq4wyfa76udn85423gqgqh1f"
        />
      </head>
      <body
        className={`${gtWalsheim.variable} font-sans flex flex-col max-h-screen`}
      >
        <main className="h-screen">{children}</main>
      </body>
    </html>
  );
}
