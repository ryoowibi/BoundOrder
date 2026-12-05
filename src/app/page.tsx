import { getIntegrationReadiness } from "@/config/env";

export const dynamic = "force-dynamic";

function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
        ok
          ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
          : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
      }`}
    >
      {ok ? "Ready" : "Pending"} · {label}
    </span>
  );
}

export default function HomePage() {
  const readiness = getIntegrationReadiness();

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-2 border-b border-slate-800 pb-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            BoundOrder
          </h1>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300">
            ETHGlobal Agentic Markets · Classic Track
          </span>
        </div>
        <p className="text-sm text-slate-400">
          Each conditional DeFi order lives as an isolated ENSv2 subname. The AI
          agent evaluates 3 live market signals to choose{" "}
          <code className="text-slate-200">WAIT_DEFER</code> or{" "}
          <code className="text-slate-200">EXECUTE</code>—never able to alter
          owner order bounds.
        </p>
      </header>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">
          Milestone 1 — Testnet Readiness
        </h2>
        <div className="flex flex-wrap gap-2">
          <StatusBadge ok={readiness.evm.ready} label="EVM Sepolia / ENSv2" />
          <StatusBadge ok={readiness.hedera.ready} label="Hedera Testnet" />
          <StatusBadge ok={readiness.uniswap.ready} label="Uniswap API" />
          <StatusBadge ok={readiness.ai.ready} label="3-Signal LLM" />
        </div>
        <p className="mt-4 text-xs text-slate-400">
          Populate <code className="text-slate-200">.env.local</code> from{" "}
          <code className="text-slate-200">.env.example</code> and run{" "}
          <code className="text-slate-200">npm run smoke:env</code> before
          proceeding to Milestone 2 (ENSv2 isolated resolvers).
        </p>
      </section>
    </main>
  );
}
