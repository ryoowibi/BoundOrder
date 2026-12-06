import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BoundOrder — Trade Orders for AI Agents, Never Your Wallet",
  description:
    "Conditional DeFi orders locked to isolated ENSv2 subnames, evaluated with live 3-signal AI + Hedera HCS audit logs, and executed with strict caps on SaucerSwap & Uniswap.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={mono.variable}>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=cabinet-grotesk@500,700,800&f[]=satoshi@400,500,700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F4F2EC] text-[#121211] antialiased selection:bg-[#121211] selection:text-[#F4F2EC]">
        {children}
      </body>
    </html>
  );
}
