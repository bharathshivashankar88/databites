import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { SITE_URL } from "@/lib/local";
import "./globals.css";

const body = Archivo({ subsets: ["latin"], weight: ["500", "700", "800", "900"], style: ["normal", "italic"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Data Bites: live trivia on real data", template: "%s · Data Bites" },
  description: "Five quick questions on real data. Win a medal, see where you rank live, then dare a friend to beat it.",
  openGraph: { siteName: "Data Bites", type: "website", title: "Data Bites: small bites, big brain energy", description: "Five quick questions on real data. See where you rank live, then dare a friend." },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#1D4A4C", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={body.variable}>
      <body>{children}</body>
    </html>
  );
}
