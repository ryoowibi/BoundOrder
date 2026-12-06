"use client";

import type { BoundOrder } from "@/orders/schema";

/* fffuel.co-inspired SVG paper grain + soft organic radial wash + fading architectural grid */
export function SurfaceAtmosphere() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Warm editorial radial light washes */}
      <div
        className="absolute -top-40 right-[-10%] h-[540px] w-[540px] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(13,110,79,0.12) 0%, rgba(13,110,79,0.03) 48%, transparent 74%)",
        }}
      />
      <div
        className="absolute -top-24 left-[-8%] h-[480px] w-[480px] rounded-full opacity-80 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(217,168,94,0.14) 0%, rgba(217,168,94,0.03) 50%, transparent 74%)",
        }}
      />

      {/* Fading hairline architectural grid */}
      <svg
        className="absolute inset-x-0 top-0 h-[620px] w-full opacity-[0.38]"
        style={{
          maskImage:
            "radial-gradient(ellipse 80% 70% at 50% 18%, black 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 70% at 50% 18%, black 35%, transparent 100%)",
        }}
      >
        <defs>
          <pattern
            id="arch-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="rgba(18,18,17,0.08)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#arch-grid)" />
      </svg>

      {/* Genuine SVG fractalNoise grain overlay */}
      <svg className="h-full w-full opacity-[0.045] mix-blend-multiply">
        <filter id="boundorder-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#boundorder-grain)" />
      </svg>
    </div>
  );
}

/* Crisp custom inline icons (zero emojis) */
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
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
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

/* Bespoke 3D-Perspective Interactive Architectural Vault Artifact in the Hero */
export function SubnameVaultArtifact({
  parentName,
  orders,
  selectedOrderId,
  hederaCapHbar,
  uniswapCapWeth,
  onSelectOrder,
}: {
  parentName: string;
  orders: BoundOrder[];
  selectedOrderId: string;
  hederaCapHbar: number | null;
  uniswapCapWeth: string | null;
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

  return (
    <div className="vault-stage relative">
      {/* Subtle floating shadow halo */}
      <div
        aria-hidden="true"
        className="absolute inset-x-8 -bottom-5 h-10 rounded-full bg-[#121211]/10 blur-2xl"
      />

      <div className="vault-plate relative overflow-hidden rounded-[22px] border border-[#121211]/12 bg-gradient-to-b from-white via-[#FCFBF8] to-[#F5F2EA] p-5">
        {/* Subtle engraved architectural corner ticks */}
        <div className="flex items-center justify-between border-b border-[#121211]/8 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#121211] text-white">
              <LockIcon className="h-3.5 w-3.5" />
            </span>
            <div>
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#78756C]">
                ENSv2 Root Authority
              </div>
              <div className="font-mono text-sm font-bold text-[#121211]">
                {parentName}
              </div>
            </div>
          </div>
          <span className="rounded-full border border-[#121211]/10 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#57544C]">
            2 Isolated Proxies
          </span>
        </div>

        {/* Animated SVG circuit branches connecting parent -> 2 isolated resolvers */}
        <div className="relative flex justify-center py-2">
          <svg
            viewBox="0 0 320 44"
            className="h-11 w-full max-w-[320px]"
            fill="none"
          >
            <path
              d="M160 0 V14 C160 22 156 24 146 24 H84 C74 24 70 28 70 36 V44"
              stroke={auth01 ? "#0D6E4F" : "#B42318"}
              strokeWidth="1.6"
              className={auth01 ? "animate-signal-flow" : ""}
              opacity={auth01 ? 0.85 : 0.45}
            />
            <path
              d="M160 0 V14 C160 22 164 24 174 24 H236 C246 24 250 28 250 36 V44"
              stroke={auth02 ? "#0D6E4F" : "#B42318"}
              strokeWidth="1.6"
              className={auth02 ? "animate-signal-flow" : ""}
              opacity={auth02 ? 0.85 : 0.45}
            />
            <circle cx="160" cy="4" r="3" fill="#121211" />
            <circle
              cx="70"
              cy="40"
              r="3"
              fill={auth01 ? "#0D6E4F" : "#B42318"}
            />
            <circle
              cx="250"
              cy="40"
              r="3"
              fill={auth02 ? "#0D6E4F" : "#B42318"}
            />
          </svg>
        </div>

        {/* Two Tactile Subname Circuit Plates */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            {
              order: order01,
              fallbackId: "order-01",
              fallbackSub: `order-01.${parentName}`,
              venue: "Hedera · SaucerSwap V1",
              authorized: auth01,
              cap:
                hederaCapHbar !== null
                  ? `${hederaCapHbar.toFixed(1)} HBAR cap`
                  : "10 HBAR cap",
            },
            {
              order: order02,
              fallbackId: "order-02",
              fallbackSub: `order-02.${parentName}`,
              venue: "Sepolia · Uniswap API",
              authorized: auth02,
              cap: uniswapCapWeth
                ? `${Number(uniswapCapWeth).toFixed(4)} WETH cap`
                : "0.002 WETH cap",
            },
          ].map((item) => {
            const id = item.order?.id ?? item.fallbackId;
            const active = selectedOrderId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectOrder(id);
                  document
                    .getElementById("orders")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className={`group rounded-2xl border p-3.5 text-left transition-all duration-200 ${
                  active
                    ? "border-[#121211] bg-white shadow-sm"
                    : "border-[#121211]/10 bg-white/70 hover:border-[#121211]/35 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#121211]">
                    {id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      item.authorized
                        ? "bg-[#E6F4EE] text-[#0D6E4F]"
                        : "bg-[#FDECEB] text-[#B42318]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        item.authorized ? "bg-[#0D6E4F]" : "bg-[#B42318]"
                      }`}
                    />
                    {item.authorized ? "Active" : "Revoked"}
                  </span>
                </div>
                <div className="mt-2 font-mono text-xs font-semibold text-[#121211]">
                  {item.order?.mandate.pair ??
                    (id === "order-01" ? "WHBAR/SAUCE" : "WETH/USDC")}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6E6B62]">
                  {item.venue}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#121211]/6 pt-2 font-mono text-[10px] text-[#57544C]">
                  <span>{item.cap}</span>
                  <span className="text-[#121211] opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100">
                    Inspect →
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Architectural Security Strip */}
        <div className="mt-3.5 flex items-center justify-between rounded-xl bg-[#121211] px-3.5 py-2.5 text-[11px] text-[#E9E6DE]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldIcon className="h-3.5 w-3.5 text-[#5EEAD4]" />
            Agent write scope: <code className="font-mono text-white">status, txHash</code>
          </span>
          <span className="font-mono text-[10px] text-[#A8A49A]">
            EAC-ENFORCED
          </span>
        </div>
      </div>
    </div>
  );
}
