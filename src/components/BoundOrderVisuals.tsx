"use client";

import { useEffect, useRef, useState } from "react";
import type { BoundOrder } from "@/orders/schema";

/* Official BoundOrder Brand Mark (B + Ascending Bars) */
export function BoundOrderLogo({
  dark = false,
  compact = false,
}: {
  dark?: boolean;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logo-mark.png"
        alt="BoundOrder"
        width={28}
        height={28}
        className="h-7 w-7 shrink-0 rounded-md object-contain"
      />
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[-0.03em] leading-none">
          <span className={dark ? "text-[#F3F2EE]" : "text-[#0E1113]"}>
            Bound
          </span>
          <span className={dark ? "text-[#34D399]" : "text-[#0B7A54]"}>
            Order
          </span>
        </span>
      )}
    </span>
  );
}

/* Clean Minimalist Vector Icons */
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
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

export function ArrowRightIcon({
  className = "h-3.5 w-3.5",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function RefreshIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 11a8 8 0 1 0 2 5.3" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

export function CopyIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/* Real Local Ecosystem Protocol Icons (Inspired by Leetaudit's protocol mark craft) */
const ECOSYSTEM_MARKS = [
  { name: "ENSv2", src: "/protocols/ens.webp" },
  { name: "Hedera", src: "/protocols/hedera.webp" },
  { name: "SaucerSwap", src: "/protocols/saucerswap.webp" },
  { name: "Uniswap", src: "/protocols/uniswap.webp" },
  { name: "Chainlink", src: "/protocols/chainlink.webp" },
];

export function ProtocolMarkStrip() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      {ECOSYSTEM_MARKS.map((item) => (
        <div
          key={item.name}
          className="group inline-flex items-center gap-2 text-xs text-[#5E6568] transition-colors duration-200 hover:text-[#0E1113]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.src}
            alt={item.name}
            width={20}
            height={20}
            className="h-5 w-5 rounded-full object-cover opacity-85 shadow-xs transition-all duration-300 group-hover:-translate-y-0.5 group-hover:opacity-100"
          />
          <span className="font-medium tracking-[-0.01em]">{item.name}</span>
        </div>
      ))}
    </div>
  );
}

/* Laurel-Inspired Interactive 3D Frosted-Glass Mandate Monoliths */
export function GlassMandateMonoliths({
  orders,
  selectedOrderId,
  hederaCapHbar,
  uniswapCapWeth,
  onSelectOrder,
}: {
  orders: BoundOrder[];
  selectedOrderId: string;
  hederaCapHbar: number | null;
  uniswapCapWeth: string | null;
  onSelectOrder: (orderId: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const order01 = orders.find((o) => o.id === "order-01");
  const order02 = orders.find((o) => o.id === "order-02");

  const auth01 =
    orders.length === 0
      ? true
      : Boolean(order01?.agentHasStatusRole && order01?.agentHasTxHashRole);
  const auth02 =
    orders.length === 0
      ? true
      : Boolean(order02?.agentHasStatusRole && order02?.agentHasTxHashRole);

  const slabs = [
    {
      id: "order-01",
      subname: "order-01",
      pair: order01?.mandate.pair ?? "WHBAR / SAUCE",
      venue: "Hedera · SaucerSwap",
      icon: "/protocols/saucerswap.webp",
      chainIcon: "/protocols/hedera.webp",
      authorized: auth01,
      allowance:
        hederaCapHbar !== null ? `${hederaCapHbar.toFixed(1)} HBAR` : "9.0 HBAR",
      cap: `${order01?.mandate.maxAmount ?? "10"} HBAR cap`,
      tone: auth01 ? ("emerald" as const) : ("crimson" as const),
      baseRotateY: -17,
      offsetY: 0,
    },
    {
      id: "order-02",
      subname: "order-02",
      pair: order02?.mandate.pair ?? "WETH / USDC",
      venue: "Sepolia · Uniswap API",
      icon: "/protocols/uniswap.webp",
      chainIcon: "/protocols/ethereum.webp",
      authorized: auth02,
      allowance: uniswapCapWeth
        ? `${Number(uniswapCapWeth).toFixed(4)} WETH`
        : "0.0015 WETH",
      cap: `${order02?.mandate.maxAmount ?? "0.002"} WETH cap`,
      tone: auth02 ? ("silver" as const) : ("crimson" as const),
      baseRotateY: -22,
      offsetY: 22,
    },
  ];

  return (
    <div
      ref={stageRef}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        setTilt({ x: nx * 10, y: ny * -7 });
      }}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="monolith-stage relative flex flex-col items-center justify-center gap-5 py-4 sm:flex-row sm:items-end sm:gap-6 lg:justify-end"
    >
      {slabs.map((slab, idx) => {
        const isHovered = hoveredId === slab.id;
        const isSelected = selectedOrderId === slab.id;
        const toneClass =
          slab.tone === "emerald"
            ? "glass-monolith-emerald"
            : slab.tone === "crimson"
              ? "glass-monolith-crimson"
              : "glass-monolith-silver";
        const accentHex =
          slab.tone === "emerald"
            ? "#0B7A54"
            : slab.tone === "crimson"
              ? "#B42318"
              : "#334155";
        const glowHex =
          slab.tone === "emerald"
            ? "#10B981"
            : slab.tone === "crimson"
              ? "#EF4444"
              : "#64748B";

        return (
          <button
            key={slab.id}
            type="button"
            onMouseEnter={() => setHoveredId(slab.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => {
              onSelectOrder(slab.id);
              document
                .getElementById("orders")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            style={{
              transform: `rotateY(${
                isHovered ? slab.baseRotateY * 0.35 + tilt.x : slab.baseRotateY + tilt.x
              }deg) rotateX(${tilt.y}deg) translateY(${
                isHovered ? slab.offsetY - 10 : slab.offsetY
              }px)`,
            }}
            className={`glass-monolith ${toneClass} group flex h-[340px] w-full max-w-[260px] flex-col justify-between rounded-[4px] p-5 text-left sm:h-[380px] sm:w-[235px]`}
          >
            {/* Top Minimal Monolith Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slab.icon}
                  alt={slab.venue}
                  width={22}
                  height={22}
                  className="h-5.5 w-5.5 rounded-full object-cover"
                />
                <span className="font-mono text-[11px] font-medium text-[#0E1113]">
                  {slab.subname}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[#4C5457]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: glowHex,
                    boxShadow: `0 0 8px ${glowHex}`,
                  }}
                />
                {slab.authorized ? "Active" : "Revoked"}
              </span>
            </div>

            {/* Laurel-Inspired Etched Cryptographic Permission Tree Inside Glass */}
            <div className="my-2 flex flex-1 items-center justify-center">
              <svg
                viewBox="0 0 180 175"
                className="h-44 w-full"
                fill="none"
                aria-hidden="true"
              >
                {/* Root authority node -> isolated policy split -> bounded execution leaves */}
                <path
                  d="M90 16 L54 78 M90 16 L126 78"
                  stroke="#0E1113"
                  strokeOpacity="0.28"
                  strokeWidth="1"
                />
                <path
                  d="M54 78 L34 146 M54 78 L66 146 M126 78 L114 146 M126 78 L146 146"
                  stroke="#0E1113"
                  strokeOpacity="0.22"
                  strokeWidth="0.9"
                />
                {idx === 0 && (
                  <path
                    d="M90 16 L90 78 L90 146"
                    stroke={accentHex}
                    strokeOpacity="0.45"
                    strokeWidth="1"
                  />
                )}

                {/* Root & mid nodes */}
                <circle cx="90" cy="16" r="3" fill="#FFFFFF" stroke="#0E1113" strokeOpacity="0.45" />
                <circle cx="54" cy="78" r="2.5" fill="#FFFFFF" stroke="#0E1113" strokeOpacity="0.38" />
                <circle cx="126" cy="78" r="2.5" fill="#FFFFFF" stroke="#0E1113" strokeOpacity="0.38" />
                {idx === 0 && (
                  <circle cx="90" cy="78" r="2.5" fill="#FFFFFF" stroke={accentHex} />
                )}

                {/* Luminous bounded leaf nodes (echoing Laurel's glowing crystal points) */}
                {(idx === 0 ? [34, 66, 90, 114, 146] : [34, 66, 114, 146]).map(
                  (cx, i) => (
                    <g key={cx}>
                      <circle
                        cx={cx}
                        cy={146}
                        r="8"
                        fill={glowHex}
                        fillOpacity="0.16"
                        className="animate-node-pulse"
                        style={{ animationDelay: `${i * 380}ms` }}
                      />
                      <circle cx={cx} cy={146} r="2.6" fill={glowHex} />
                    </g>
                  )
                )}
              </svg>
            </div>

            {/* Bottom Quiet Glass Etched Readout */}
            <div className="border-t border-[#0E1113]/10 pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-[#0E1113]">
                  {slab.pair}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#4C5457]">
                  {slab.allowance}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#6B7275]">
                <span>{slab.venue}</span>
                <span
                  className={`transition-transform duration-200 ${
                    isHovered || isSelected
                      ? "translate-x-0.5 text-[#0E1113]"
                      : ""
                  }`}
                >
                  →
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* Leetaudit-Inspired Scroll-Driven Word-by-Word Editorial Statement */
export function ScrollRevealStatement({ text }: { text: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setProgress(1);
      return;
    }

    let rafId = 0;
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Starts revealing as top enters 85% viewport, completes when top passes 26%
      const raw = (vh * 0.85 - rect.top) / (vh * 0.58);
      const clamped = Math.max(0.18, Math.min(1, raw));
      setProgress(clamped);
    };

    const onScroll = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const words = text.split(" ");

  return (
    <div ref={containerRef}>
      <p className="font-serif-editorial text-[28px] leading-[1.24] tracking-[-0.02em] sm:text-[40px] lg:text-[46px]">
        {words.map((word, index) => {
          const threshold = (index + 1) / words.length;
          const lit = progress >= threshold * 0.92;
          return (
            <span
              key={`${word}-${index}`}
              className="transition-colors duration-300"
              style={{
                color: lit ? "#0E1113" : "#C5C4BE",
              }}
            >
              {word}{" "}
            </span>
          );
        })}
      </p>
    </div>
  );
}
