import localFont from "next/font/local";
import "./globals.css";
import ConditionalNav from "@/components/nav/ConditionalNav";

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
  title: "Lumi | AI Marketing Assistant",
  description: "AI Marketing Assistant App | Lumi",
  icons: {
    icon: '/favicon.png',
    shortcut: '/favicon.png',
    apple: '/favicon.png',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${gtWalsheim.variable} font-sans flex flex-col max-h-screen`}>
        <ConditionalNav />
        <main className="h-screen">{children}</main>
      </body>
    </html>
  );
}
