import type { Metadata } from "next";
import localFont from "next/font/local";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";

const switzer = localFont({
  src: "./fonts/Switzer-Variable.woff2",
  variable: "--font-switzer",
  weight: "100 900",
  style: "normal",
  display: "swap",
});

const zodiak = localFont({
  src: [
    {
      path: "./fonts/Zodiak-Variable.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "./fonts/Zodiak-VariableItalic.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
  variable: "--font-zodiak",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BoundOrder — Trade Orders for AI Agents, Never Your Wallet",
  description:
    "Give an AI agent a capped swap order—never full wallet access. Isolated ENSv2 subname mandates, 3-signal AI checks anchored to Hedera HCS, and bounded execution on SaucerSwap & Uniswap.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${switzer.variable} ${zodiak.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#F3F2EE] text-[#121B1C] antialiased selection:bg-[#121B1C] selection:text-[#F3F2EE]">
        {children}
      </body>
    </html>
  );
}
