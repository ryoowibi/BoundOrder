import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BoundOrder — Conditional DeFi Orders as Live ENSv2 Subnames",
  description:
    "AI conditional-order agent powered by ENSv2 per-order isolated resolvers, Hedera SaucerSwap + HCS, and Uniswap Sepolia.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
