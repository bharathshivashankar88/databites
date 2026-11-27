import type { Metadata, Viewport } from "next";
import { Archivo, Righteous } from "next/font/google";
import { SITE_URL } from "@/lib/local";
import "./globals.css";

const display = Righteous({ subsets: ["latin"], weight: "400", variable: "--font-display", display: "swap" });
const body = Archivo({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Data Bites: live trivia on real data", template: "%s · Data Bites" },
  description: "Five quick questions on real data. Win a medal, see where you rank live, then dare a friend to beat it.",
  openGraph: { siteName: "Data Bites", type: "website" },
};

export const viewport: Viewport = { themeColor: "#F3E6C8", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
