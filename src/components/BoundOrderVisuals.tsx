"use client";

import type { ReactNode } from "react";
import type { BoundOrder } from "@/orders/schema";
import {
  BoundOrderVault3D,
  type VaultPulseMode,
} from "@/components/BoundOrderVault3D";

/* fffuel.co-inspired tactile paper grain + subtle hairline coordinate grid */
export function SurfaceAtmosphere() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Subtle architectural radial washes anchored to brand emerald & warm parchment */}
      <div
        className="absolute -top-36 right-[-8%] h-[520px] w-[520px] rounded-full opacity-75 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(11,122,84,0.10) 0%, rgba(11,122,84,0.02) 52%, transparent 74%)",
        }}
      />
      <div
        className="absolute -top-20 left-[-6%] h-[440px] w-[440px] rounded-full opacity-75 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(188,162,118,0.12) 0%, rgba(188,162,118,0.02) 54%, transparent 76%)",
        }}
      />

      {/* Fading architectural 48px hairline grid in hero band */}
      <svg
        className="absolute inset-x-0 top-0 h-[560px] w-full opacity-[0.34]"
        style={{
          maskImage:
            "radial-gradient(ellipse 84% 72% at 50% 14%, black 30%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 84% 72% at 50% 14%, black 30%, transparent 100%)",
        }}
      >
        <defs>
          <pattern
            id="bo-swiss-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="rgba(18,27,28,0.085)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#bo-swiss-grid)" />
      </svg>

      {/* Subtle tactile cotton-paper SVG noise overlay */}
      <svg className="h-full w-full opacity-[0.032] mix-blend-multiply">
        <filter id="bo-paper-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#bo-paper-grain)" />
      </svg>
    </div>
  );
}

/* Cursor-tracking ceramic spotlight surface (60fps CSS variable tracking) */
export function SpotlightPanel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
      }}
      className={`spotlight-surface ${className}`}
    >
      {children}
    </div>
  );
}

/* Official BoundOrder Brand Mark (B + Ascending Bars, sourced from user brand asset) */
export function BoundOrderLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logo-mark.png"
        alt="BoundOrder logo"
        width={32}
        height={32}
        className="h-8 w-8 shrink-0 rounded-lg object-contain transition-transform duration-200 hover:scale-105"
      />
      {!compact && (
        <span className="font-display text-[19px] font-bold tracking-[-0.03em] leading-none">
          <span className="text-[#121B1C]">Bound</span>
          <span className="text-[#0B7A54]">Order</span>
        </span>
      )}
    </span>
  );
}

/* Crisp custom inline icons */
export function LockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function ShieldIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 2.5 4.5 6v5.7c0 4.9 3.2 8.7 7.5 9.8 4.3-1.1 7.5-4.9 7.5-9.8V6L12 2.5Z" />
      <path d="m9 12.2 2 2 4-4.2" />
    </svg>
  );
}

export function SparkleIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 3 14.3 9.7 21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z" />
    </svg>
  );
}

export function ArrowUpRightIcon({
  className = "h-3.5 w-3.5",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

export function BoltIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z" />
    </svg>
  );
}

export function RefreshIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 11a8 8 0 1 0 2 5.3" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

export function CopyIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/* Futuristic Interactive 3D Cryptographic Vault + Live Isolated Subname Switcher */
export function SubnameVaultArtifact({
  parentName,
  orders,
  selectedOrderId,
  hederaCapHbar,
  uniswapCapWeth,
  vaultPulse,
  onSelectOrder,
}: {
  parentName: string;
  orders: BoundOrder[];
  selectedOrderId: string;
  hederaCapHbar: number | null;
  uniswapCapWeth: string | null;
  vaultPulse?: { mode: VaultPulseMode; nonce: number } | null;
  onSelectOrder: (orderId: string) => void;
}) {
  const order01 = orders.find((o) => o.id === "order-01");
  const order02 = orders.find((o) => o.id === "order-02");

  const auth01 = Boolean(
    order01?.agentHasStatusRole && order01?.agentHasTxHashRole
  );
  const auth02 = Boolean(
    order02?.agentHasStatusRole && order02?.agentHasTxHashRole
  );

  const max01 = Number.parseFloat(order01?.mandate.maxAmount ?? "10") || 10;
  const rem01 = hederaCapHbar ?? 0;
  const pct01 = Math.max(0, Math.min(100, Math.round((rem01 / max01) * 100)));

  const max02 = Number.parseFloat(order02?.mandate.maxAmount ?? "0.002") || 0.002;
  const rem02 = uniswapCapWeth ? Number.parseFloat(uniswapCapWeth) : 0;
  const pct02 = Math.max(0, Math.min(100, Math.round((rem02 / max02) * 100)));

  const channels = [
    {
      id: order01?.id ?? "order-01",
      pair: order01?.mandate.pair ?? "WHBAR/SAUCE",
      venue: "Hedera · SaucerSwap V1",
      authorized: auth01,
      capText:
        hederaCapHbar !== null
          ? `${hederaCapHbar.toFixed(1)} / ${max01} HBAR`
          : "Loading cap…",
      pct: pct01,
    },
    {
      id: order02?.id ?? "order-02",
      pair: order02?.mandate.pair ?? "WETH/USDC",
      venue: "Sepolia · Uniswap API",
      authorized: auth02,
      capText: uniswapCapWeth
        ? `${Number(uniswapCapWeth).toFixed(4)} / ${max02} WETH`
        : "Loading cap…",
      pct: pct02,
    },
  ];

  return (
    <div className="blueprint-frame relative overflow-hidden rounded-xl">
      {/* Top Specification Header Bar */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[#121B1C]/14 bg-[#F7F6F2] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#121B1C] text-[#25C38C]">
            <LockIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#535F60]">
              Root Authority · 3D Vault
            </div>
            <div className="truncate font-mono text-sm font-bold text-[#121B1C]">
              {parentName}
            </div>
          </div>
        </div>

        <span className="shrink-0 rounded-md border border-[#121B1C]/15 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#121B1C]">
          2 Isolated Proxies
        </span>
      </div>

      {/* Real-Time Interactive WebGL PBR 3D Cryptographic Vault */}
      <div className="border-b border-[#121B1C]/16">
        <BoundOrderVault3D
          selectedOrderId={selectedOrderId}
          order01Authorized={orders.length === 0 ? true : auth01}
          order02Authorized={orders.length === 0 ? true : auth02}
          externalPulse={vaultPulse}
        />
      </div>

      {/* Two Interactive Isolated Order Chambers */}
      <div className="bg-[#FAF9F5] p-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {channels.map((ch) => {
            const active = selectedOrderId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectOrder(ch.id)}
                className={`tactile-press group flex flex-col justify-between rounded-lg border p-3 text-left transition-all duration-150 ${
                  active
                    ? "border-[#121B1C] bg-white shadow-[0_6px_18px_-12px_rgba(18,27,28,0.28)]"
                    : "border-[#121B1C]/12 bg-white/75 hover:border-[#121B1C]/45 hover:bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#121B1C]">
                      {ch.id}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${
                        ch.authorized
                          ? "bg-[#E4F5EE] text-[#0B7A54]"
                          : "bg-[#FDECEB] text-[#B42318]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          ch.authorized ? "bg-[#0B7A54]" : "bg-[#B42318]"
                        }`}
                      />
                      {ch.authorized ? "Active" : "Revoked"}
                    </span>
                  </div>

                  <div className="mt-2 font-mono text-[13px] font-bold tracking-tight text-[#121B1C]">
                    {ch.pair}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#535F60]">
                    {ch.venue}
                  </div>
                </div>

                {/* Live Allowance Bar */}
                <div className="mt-3 space-y-1.5 border-t border-[#121B1C]/8 pt-2">
                  <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                    <span className="text-[#535F60]">Allowance</span>
                    <span className="font-semibold text-[#121B1C]">
                      {ch.capText}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-sm bg-[#E5E3DC]">
                    <div
                      className={`allowance-bar h-full transition-all duration-500 ${
                        ch.authorized ? "bg-[#0B7A54]" : "bg-[#B42318]"
                      }`}
                      style={{ width: `${ch.pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Permission Wall Footer (Dark Brand Obsidian Strip) */}
      <div className="grid grid-cols-1 gap-2 border-t border-[#121B1C] bg-[#121B1C] px-4 py-2.5 text-[11px] text-[#E6ECEA] sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-xs bg-[#25C38C]" />
          <span className="truncate">
            Agent writes:{" "}
            <code className="font-mono font-semibold text-white">
              status, txHash
            </code>
          </span>
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <span className="h-2 w-2 shrink-0 rounded-xs bg-[#F97066]" />
          <span className="truncate font-mono text-[10px] text-[#B8C4C4]">
            Hard-revert: <span className="text-white">maxAmount, slippage</span>
          </span>
        </div>
      </div>
    </div>
  );
}
