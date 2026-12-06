import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BoundOrder — Give an AI Agent a Trade Order, Never Your Wallet",
  description:
    "Conditional DeFi orders locked to isolated ENSv2 subnames, evaluated with live 3-signal AI + Hedera HCS audit logs, and executed with strict caps on SaucerSwap & Uniswap.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-[#F7F6F2] text-[#141413] antialiased selection:bg-[#141413] selection:text-[#F7F6F2]">
        {children}
      </body>
    </html>
  );
}
