import type { Metadata } from "next";
import { Geist, Inter_Tight } from "next/font/google";
import { LANGUAGES } from "@/lib/languages";
import "../globals.css";

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin", "latin-ext"],
});

// Only for the admin panel, so the booking page does not load it.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Scheduler", template: "%s | Scheduler" },
};

export const generateStaticParams = () => LANGUAGES.map((lang) => ({ lang }));

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  return (
    <html
      lang={(await params).lang}
      className={`${interTight.variable} ${geist.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
