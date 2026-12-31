import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "JJ Dakwerken | Dakwerkers uit Bilzen",
  description:
    "Dakwerkers uit Bilzen voor hellende en platte daken, gevelbekleding en zinkwerk. Vrijblijvend plaatsbezoek in Limburg en ver daarbuiten.",
  robots: { index: false }, // concept: remove when the site goes live
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="nl" className={geist.variable}>
      <body>{children}</body>
    </html>
  );
}
