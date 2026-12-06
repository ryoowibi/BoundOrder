"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AIDecision,
  BoundOrder,
  EnforcementResult,
  HcsReceipt,
  SignalSnapshot,
} from "@/orders/schema";

interface HcsMessageRow {
  sequenceNumber: number;
  consensusTimestamp: string;
  rawText: string;
  parsed: {
    type?: string;
    orderId?: string;
    ensSubname?: string;
    venue?: string;
    summary?: string;
    timestamp?: string;
  } | null;
  hashscanUrl: string;
}

interface PendingSchedule {
  scheduleId: string;
  memo: string;
  executed: boolean;
  deleted: boolean;
  hashscanUrl: string;
}

interface OrdersApiResponse {
  ok: boolean;
  error?: string;
  parentName: string;
  hcsTopicId: string;
  hashscanTopicUrl: string;
  signers: {
    evmOwner: string;
    evmAgent: string;
    hederaOwner: string;
    hederaAgent: string;
  };
  balances: {
    hederaAgentHbar: number | null;
    hederaAgentSauce: string | null;
    hederaOwnerToAgentAllowanceHbar: number;
    uniswapAllowance: {
      wethBalanceEth: string;
      wethToPermit2AllowanceEth: string;
      permit2ToRouterAllowanceEth: string;
      permit2ExpirationIso: string | null;
    } | null;
  };
  orders: BoundOrder[];
  hcsMessages: HcsMessageRow[];
  pendingSchedules: PendingSchedule[];
}

interface EvaluationResultState {
  signals: SignalSnapshot;
  aiDecision: AIDecision;
  enforcement: EnforcementResult;
  hcs: HcsReceipt;
}

interface ActionReceiptBanner {
  kind: "success" | "error" | "revert";
  title: string;
  detail: string;
  links?: Array<{ label: string; href: string }>;
}

function shortAddr(value?: string): string {
  if (!value) return "—";
  if (value.length <= 16) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function statusPillClass(status: string): string {
  switch (status) {
    case "filled":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    case "awaiting_human_approval":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    case "cancelled":
    case "rejected":
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
    default:
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
  }
}

function decisionPillClass(action: string): string {
  switch (action) {
    case "EXECUTE_FULL":
    case "EXECUTE_PARTIAL":
      return "bg-emerald-500/20 text-emerald-200 border-emerald-400/40";
    case "WAIT_DEFER":
      return "bg-amber-500/20 text-amber-200 border-amber-400/40";
    default:
      return "bg-rose-500/20 text-rose-200 border-rose-400/40";
  }
}

export default function BoundOrderConsole() {
  const [data, setData] = useState<OrdersApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [busyByOrder, setBusyByOrder] = useState<Record<string, string | null>>({});
  const [evalByOrder, setEvalByOrder] = useState<
    Record<string, EvaluationResultState>
  >({});
  const [bannerByOrder, setBannerByOrder] = useState<
    Record<string, ActionReceiptBanner | null>
  >({});
  const [amountInputByOrder, setAmountInputByOrder] = useState<
    Record<string, string>
  >({
    "order-01": "1",
    "order-02": "0.0005",
  });
  const [editingOrder, setEditingOrder] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    maxAmount: "",
    maxSlippageBps: "",
    humanApprovalThreshold: "",
    strategyIntent: "",
  });

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      const json = (await res.json()) as OrdersApiResponse;
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const setBusy = (orderId: string, label: string | null) =>
    setBusyByOrder((prev) => ({ ...prev, [orderId]: label }));

  const setBanner = (orderId: string, banner: ActionReceiptBanner | null) =>
    setBannerByOrder((prev) => ({ ...prev, [orderId]: banner }));

  async function handleEvaluate(orderId: string) {
    setBusy(orderId, "Evaluating 3 live signals + Gemini AI + HCS…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/evaluate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Evaluation failed");
      }
      setEvalByOrder((prev) => ({
        ...prev,
        [orderId]: {
          signals: json.signals,
          aiDecision: json.aiDecision,
          enforcement: json.enforcement,
          hcs: json.hcs,
        },
      }));
      setBanner(orderId, {
        kind: "success",
        title: `AI Decision Logged to HCS (Seq #${json.hcs.sequenceNumber})`,
        detail: `Final Enforced Action: ${json.enforcement.finalAction} · Mode: ${json.enforcement.executionMode}`,
        links: [{ label: `HashScan HCS Topic #${json.hcs.sequenceNumber}`, href: json.hcs.hashscanUrl }],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Evaluation Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleExecute(
    order: BoundOrder,
    overrideAmount?: number,
    forceSchedule?: boolean
  ) {
    const rawAmt = overrideAmount ?? Number.parseFloat(amountInputByOrder[order.id] || "0");
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setBanner(order.id, {
        kind: "error",
        title: "Invalid Amount",
        detail: "Enter a positive amount within ENSv2 maxAmount.",
      });
      return;
    }

    setBusy(
      order.id,
      forceSchedule
        ? "Creating Hedera Scheduled Transaction + ENSv2 update…"
        : order.mandate.venue === "hedera_saucerswap"
          ? "Executing SaucerSwap V1 swap + ENSv2 + HCS…"
          : "Executing Uniswap Trading API Sepolia swap + Capped Permit2…"
    );
    setBanner(order.id, null);

    try {
      const res = await fetch(`/api/orders/${order.id}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: rawAmt,
          forceSchedule: Boolean(forceSchedule),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Execution failed");
      }

      if (json.mode === "SCHEDULED_APPROVAL" && json.scheduled) {
        setBanner(order.id, {
          kind: "success",
          title: `Hedera Scheduled Tx Created (${json.scheduled.scheduleId})`,
          detail: `Amount ${rawAmt} HBAR > threshold ${order.mandate.humanApprovalThreshold} HBAR. Waiting for Owner counter-signature.`,
          links: [
            { label: `HashScan Schedule ${json.scheduled.scheduleId}`, href: json.scheduled.hashscanScheduleUrl },
            { label: "ENSv2 Status Tx", href: `https://sepolia.etherscan.io/tx/${json.scheduled.ensStatusTxHash}` },
            { label: `HCS #${json.scheduled.hcs.sequenceNumber}`, href: json.scheduled.hcs.hashscanUrl },
          ],
        });
      } else if (json.swap) {
        const isHedera = order.mandate.venue === "hedera_saucerswap";
        setBanner(order.id, {
          kind: "success",
          title: isHedera
            ? `SaucerSwap Swap Filled (${json.swap.amountInHbar} HBAR → ~${json.swap.expectedOutFormatted})`
            : `Uniswap Sepolia Swap Filled (${json.swap.amountInEth} WETH → ~${json.swap.expectedOutUsdc})`,
          detail: isHedera
            ? `Hedera Tx ${json.swap.hederaTxId} · ENSv2 status & txHash updated by Agent`
            : `Routing: ${json.swap.routing} · Capped Permit2: ${json.swap.cappedAllowanceEth} WETH`,
          links: [
            {
              label: isHedera ? "HashScan Swap Tx" : "Etherscan Swap Tx",
              href: isHedera ? json.swap.hashscanTxUrl : json.swap.etherscanSwapUrl,
            },
            {
              label: "ENSv2 Status Tx",
              href: `https://sepolia.etherscan.io/tx/${json.swap.ensStatusTxHash}`,
            },
            {
              label: `HCS #${json.swap.hcs.sequenceNumber}`,
              href: json.swap.hcs.hashscanUrl,
            },
          ],
        });
      }
      await loadOrders(true);
    } catch (err) {
      setBanner(order.id, {
        kind: "error",
        title: "Execution Blocked / Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(order.id, null);
    }
  }

  async function handleApproveSchedule(
    orderId: string,
    scheduleId: string,
    memo: string
  ) {
    const match = memo.match(/:(\d+(?:\.\d+)?)HBAR/);
    const amountHbar = match ? Number.parseFloat(match[1]) : 6;
    setBusy(orderId, `Owner signing Schedule ${scheduleId} + swapping…`);
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/approve-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId, amountHbar }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Schedule approval failed");
      }
      setBanner(orderId, {
        kind: "success",
        title: `Schedule ${scheduleId} Approved & Swapped`,
        detail: `Owner signed Hedera schedule (${amountHbar} HBAR) and SaucerSwap swap executed (~${json.swap.expectedOutFormatted}).`,
        links: [
          { label: `HashScan Schedule`, href: json.hashscanScheduleUrl },
          { label: "HashScan Swap Tx", href: json.swap.hashscanTxUrl },
          { label: `HCS #${json.swap.hcs.sequenceNumber}`, href: json.swap.hcs.hashscanUrl },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Schedule Approval Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleProveRevert(orderId: string) {
    setBusy(orderId, "Sending unauthorized Agent tx (maxAmount=999999) on Sepolia…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/prove-revert`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Revert proof failed");
      }
      setBanner(orderId, {
        kind: "revert",
        title: json.reverted
          ? "On-Chain Revert Proven: EACUnauthorizedAccountRoles"
          : "Unexpected Non-Revert",
        detail: `Agent attempted to raise maxAmount → 999999 on ${json.ensSubname}. ENSv2 PermissionedResolver rejected it on-chain.`,
        links: [
          { label: "Sepolia Reverted Tx", href: json.etherscanUrl },
          { label: `HCS #${json.hcs.sequenceNumber}`, href: json.hcs.hashscanUrl },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Revert Proof Error",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setBusy(orderId, "Cancelling order & revoking ONLY this isolated resolver + allowance…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Cancel failed");
      }
      const links: Array<{ label: string; href: string }> = [
        { label: "ENSv2 Cancelled Tx", href: `https://sepolia.etherscan.io/tx/${json.ensStatusCancelledTxHash}` },
        { label: `HCS #${json.hcs.sequenceNumber}`, href: json.hcs.hashscanUrl },
      ];
      if (json.hederaAllowanceRevoke?.hashscanUrl) {
        links.push({ label: "Hedera Allowance Revoke (0 HBAR)", href: json.hederaAllowanceRevoke.hashscanUrl });
      }
      if (json.uniswapAllowanceRevoke?.etherscanPermit2RevokeUrl) {
        links.push({ label: "Permit2 Revoke (0 WETH)", href: json.uniswapAllowanceRevoke.etherscanPermit2RevokeUrl });
      }
      setBanner(orderId, {
        kind: "revert",
        title: `Isolated Cancel Complete (${json.ensSubname})`,
        detail: "Agent role revoked on this order's isolated PermissionedResolver + venue spend cap reset to 0. Sibling order remains unaffected.",
        links,
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Cancel Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleReactivateOrder(orderId: string) {
    setBusy(orderId, "Restoring isolated ENSv2 roles & capped allowance…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/reactivate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Reactivate failed");
      }
      setBanner(orderId, {
        kind: "success",
        title: `Order Reactivated (${json.ensSubname})`,
        detail: "Owner re-granted status/txHash setter roles on isolated resolver and restored pending state.",
        links: [
          { label: "ENSv2 Pending Tx", href: `https://sepolia.etherscan.io/tx/${json.ensStatusPendingTxHash}` },
          { label: `HCS #${json.hcs.sequenceNumber}`, href: json.hcs.hashscanUrl },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Reactivate Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  function startEditMandate(order: BoundOrder) {
    setEditingOrder(order.id);
    setEditForm({
      maxAmount: order.mandate.maxAmount,
      maxSlippageBps: String(order.mandate.maxSlippageBps),
      humanApprovalThreshold: order.mandate.humanApprovalThreshold,
      strategyIntent: order.mandate.strategyIntent,
    });
  }

  async function handleSaveMandate(orderId: string) {
    setBusy(orderId, "Owner updating ENSv2 mandate records on Sepolia…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/mandate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxAmount: editForm.maxAmount,
          maxSlippageBps: Number.parseInt(editForm.maxSlippageBps, 10),
          humanApprovalThreshold: editForm.humanApprovalThreshold,
          strategyIntent: editForm.strategyIntent,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Mandate update failed");
      }
      setEditingOrder(null);
      setBanner(orderId, {
        kind: "success",
        title: "Owner Updated ENSv2 Mandate On-Chain",
        detail: "Mandate bounds written via Owner multicall to isolated PermissionedResolver.",
        links: [{ label: "Sepolia Mandate Tx", href: json.etherscanUrl }],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Mandate Update Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  const unexecutedSchedules = (data?.pendingSchedules ?? []).filter(
    (s) => !s.executed && !s.deleted
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-5 py-8">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-slate-800 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-indigo-500/40 bg-indigo-500/15 px-3 py-0.5 text-xs font-medium text-indigo-300">
              ETHGlobal Agentic Markets · Live Testnets
            </span>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-xs text-emerald-300">
              Zero Mocked Data · Live ENSv2 + Hedera + Uniswap
            </span>
          </div>
          <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-white">
            BoundOrder
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Every conditional DeFi swap order is an isolated{" "}
            <span className="font-mono text-slate-200">ENSv2 subname</span> with
            its own <span className="font-mono text-slate-200">PermissionedResolver</span>.
            The AI evaluates 3 live signals, logs to Hedera HCS, and executes within
            cryptographic caps it can never escalate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <a
              href={data.hashscanTopicUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-300 hover:border-indigo-500 hover:text-white"
            >
              HCS Topic {data.hcsTopicId} ↗
            </a>
          )}
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Refresh On-Chain State
          </button>
        </div>
      </header>

      {/* Signer & Architecture Strip */}
      {data && (
        <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs md:grid-cols-4">
          <div>
            <div className="text-slate-500">ENSv2 Parent (Sepolia)</div>
            <div className="mt-0.5 font-mono font-semibold text-indigo-300">
              {data.parentName}
            </div>
          </div>
          <div>
            <div className="text-slate-500">EVM Owner / Agent</div>
            <div className="mt-0.5 font-mono text-slate-300">
              {shortAddr(data.signers.evmOwner)} · {shortAddr(data.signers.evmAgent)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Hedera Owner → Agent Cap</div>
            <div className="mt-0.5 font-mono text-emerald-300">
              {data.balances.hederaOwnerToAgentAllowanceHbar.toFixed(2)} HBAR
              {data.balances.hederaAgentSauce
                ? ` · Agent ${data.balances.hederaAgentSauce} SAUCE`
                : ""}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sepolia WETH / Permit2 Cap</div>
            <div className="mt-0.5 font-mono text-sky-300">
              {data.balances.uniswapAllowance
                ? `${Number(data.balances.uniswapAllowance.wethBalanceEth).toFixed(4)} WETH · Cap ${Number(data.balances.uniswapAllowance.permit2ToRouterAllowanceEth).toFixed(4)}`
                : "—"}
            </div>
          </div>
        </section>
      )}

      {loading && !data && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
          Reading live ENSv2 isolated resolvers on Sepolia &amp; Hedera Mirror Node…
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          Failed to load live on-chain state: {error}
        </div>
      )}

      {/* 2 Order Cards */}
      {data && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {data.orders.map((order) => {
            const busyMsg = busyByOrder[order.id];
            const evalRes = evalByOrder[order.id];
            const banner = bannerByOrder[order.id];
            const isHedera = order.mandate.venue === "hedera_saucerswap";
            const unitLabel = isHedera ? "HBAR" : "WETH";
            const roleActive = Boolean(
              order.agentHasStatusRole && order.agentHasTxHashRole
            );

            return (
              <article
                key={order.id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-lg"
              >
                {/* Order Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-white">
                        {order.ensSubname}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusPillClass(order.status)}`}
                      >
                        {order.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-medium text-slate-200">
                        {isHedera
                          ? "Hedera Testnet · SaucerSwap V1"
                          : "Ethereum Sepolia · Uniswap Trading API"}
                      </span>
                      {order.resolverAddress && (
                        <a
                          href={`https://sepolia.etherscan.io/address/${order.resolverAddress}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-indigo-300 hover:underline"
                        >
                          Resolver {shortAddr(order.resolverAddress)} ↗
                        </a>
                      )}
                      {order.universalResolverMatch && (
                        <span className="text-emerald-400">UniversalResolver ✓</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live ENSv2 Role Isolation Matrix */}
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
                  <div>
                    <div className="text-slate-500">Agent → status/txHash</div>
                    <div
                      className={`mt-0.5 font-semibold ${roleActive ? "text-emerald-400" : "text-rose-400"}`}
                    >
                      {roleActive ? "Authorized ✓" : "REVOKED ✕"}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Agent → maxAmount</div>
                    <div className="mt-0.5 font-semibold text-amber-300">
                      {order.agentHasMaxAmountRole ? "UNLOCKED" : "Owner-Locked 🔒"}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Last ENSv2 txHash</div>
                    <div className="mt-0.5 font-mono text-slate-300">
                      {order.lastTxHash ? (
                        order.lastTxHash.startsWith("0x") ? (
                          <a
                            href={`https://sepolia.etherscan.io/tx/${order.lastTxHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-300 hover:underline"
                          >
                            {shortAddr(order.lastTxHash)} ↗
                          </a>
                        ) : (
                          <a
                            href={`https://hashscan.io/testnet/transaction/${order.lastTxHash.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-300 hover:underline"
                          >
                            {shortAddr(order.lastTxHash)} ↗
                          </a>
                        )
                      ) : (
                        "—"
                      )}
                    </div>
                  </div>
                </div>

                {/* Owner-Locked Mandate Bounds */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wider text-slate-400">
                      Owner-Locked ENSv2 Mandate
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() =>
                        editingOrder === order.id
                          ? setEditingOrder(null)
                          : startEditMandate(order)
                      }
                      className="text-indigo-300 hover:text-indigo-200 disabled:opacity-40"
                    >
                      {editingOrder === order.id ? "Close Editor" : "Edit (Owner)"}
                    </button>
                  </div>

                  {editingOrder === order.id ? (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-slate-400">maxAmount ({unitLabel})</span>
                        <input
                          value={editForm.maxAmount}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, maxAmount: e.target.value }))
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-slate-400">maxSlippageBps</span>
                        <input
                          value={editForm.maxSlippageBps}
                          onChange={(e) =>
                            setEditForm((f) => ({
                              ...f,
                              maxSlippageBps: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-slate-400">
                          Approval Threshold ({unitLabel})
                        </span>
                        <input
                          value={editForm.humanApprovalThreshold}
                          onChange={(e) =>
                            setEditForm((f) => ({
                              ...f,
                              humanApprovalThreshold: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
                        />
                      </label>
                      <label className="flex flex-col gap-1 sm:col-span-3">
                        <span className="text-slate-400">strategyIntent</span>
                        <textarea
                          rows={2}
                          value={editForm.strategyIntent}
                          onChange={(e) =>
                            setEditForm((f) => ({
                              ...f,
                              strategyIntent: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                        />
                      </label>
                      <div className="sm:col-span-3 flex justify-end">
                        <button
                          type="button"
                          disabled={Boolean(busyMsg)}
                          onClick={() => void handleSaveMandate(order.id)}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
                        >
                          Save Mandate to ENSv2 (Owner Tx)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div>
                          <span className="text-slate-500">Pair</span>
                          <div className="font-mono font-semibold text-white">
                            {order.mandate.pair}
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-500">maxAmount</span>
                          <div className="font-mono font-semibold text-white">
                            {order.mandate.maxAmount} {unitLabel}
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-500">maxSlippage</span>
                          <div className="font-mono font-semibold text-white">
                            {order.mandate.maxSlippageBps} bps
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-500">Human Threshold</span>
                          <div className="font-mono font-semibold text-white">
                            {order.mandate.humanApprovalThreshold} {unitLabel}
                          </div>
                        </div>
                      </div>
                      <p className="text-slate-400 italic">
                        &ldquo;{order.mandate.strategyIntent}&rdquo;
                      </p>
                    </div>
                  )}
                </div>

                {/* Pending Hedera Scheduled Approvals */}
                {isHedera && unexecutedSchedules.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <div className="font-semibold text-amber-200">
                      Pending Hedera Scheduled Transaction (Awaiting Owner Signature)
                    </div>
                    {unexecutedSchedules.slice(0, 2).map((s) => (
                      <div
                        key={s.scheduleId}
                        className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-2.5 py-2"
                      >
                        <div>
                          <a
                            href={s.hashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono font-semibold text-amber-300 hover:underline"
                          >
                            {s.scheduleId} ↗
                          </a>
                          <div className="text-[11px] text-slate-400">{s.memo}</div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(busyMsg)}
                          onClick={() =>
                            void handleApproveSchedule(order.id, s.scheduleId, s.memo)
                          }
                          className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                        >
                          Owner Sign &amp; Execute
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Primary Controls */}
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={() => void handleEvaluate(order.id)}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    Evaluate Live Market (3 Signals → Gemini AI → HCS)
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-1 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5">
                      <span className="text-xs text-slate-400">Amount</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={amountInputByOrder[order.id] ?? ""}
                        onChange={(e) =>
                          setAmountInputByOrder((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        className="w-full bg-transparent font-mono text-sm text-white outline-none"
                      />
                      <span className="font-mono text-xs text-slate-400">
                        {unitLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg) || !roleActive}
                      onClick={() => void handleExecute(order)}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      Execute Bounded Swap
                    </button>
                    {isHedera && (
                      <button
                        type="button"
                        disabled={Boolean(busyMsg) || !roleActive}
                        onClick={() => void handleExecute(order, 6, true)}
                        className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                      >
                        Schedule 6 HBAR
                      </button>
                    )}
                  </div>

                  {/* Security Proofs & Isolated Revoke */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => void handleProveRevert(order.id)}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40"
                    >
                      Prove EAC Revert (maxAmount=999999)
                    </button>
                    {roleActive && order.status !== "cancelled" ? (
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => void handleCancelOrder(order.id)}
                        className="flex-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        Cancel Order (Isolated Revoke)
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => void handleReactivateOrder(order.id)}
                        className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                      >
                        Reactivate Order (Owner)
                      </button>
                    )}
                  </div>
                </div>

                {/* Busy Indicator */}
                {busyMsg && (
                  <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                    ⏳ {busyMsg}
                  </div>
                )}

                {/* Action Result Banner */}
                {banner && (
                  <div
                    className={`rounded-xl border p-3.5 text-xs ${
                      banner.kind === "success"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
                        : banner.kind === "revert"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-100"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-100"
                    }`}
                  >
                    <div className="font-semibold">{banner.title}</div>
                    <p className="mt-1 opacity-90">{banner.detail}</p>
                    {banner.links && banner.links.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {banner.links.map((l) => (
                          <a
                            key={l.href + l.label}
                            href={l.href}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded border border-white/20 bg-black/25 px-2 py-0.5 font-mono text-[11px] hover:underline"
                          >
                            {l.label} ↗
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Live 3-Signal AI Evaluation & Deterministic Enforcer Panel */}
                {evalRes && (
                  <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wider text-slate-400">
                        3-Signal AI Evaluation ({evalRes.aiDecision.model})
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${decisionPillClass(evalRes.enforcement.finalAction)}`}
                      >
                        {evalRes.enforcement.finalAction}
                        {evalRes.enforcement.overriddenFromAi ? " (ENFORCER OVERRIDE)" : ""}
                      </span>
                    </div>

                    <p className="rounded-lg bg-slate-900/90 p-2.5 text-slate-200">
                      {evalRes.aiDecision.reason}
                    </p>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-800 p-2">
                        <div className="text-[11px] text-slate-500">1. Live DEX Quote</div>
                        <div className="mt-0.5 font-mono font-semibold text-white">
                          {evalRes.signals.dexExpectedOut}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Impact: {evalRes.signals.estimatedPriceImpactBps} bps
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 p-2">
                        <div className="text-[11px] text-slate-500">2. Reference Oracle</div>
                        <div className="mt-0.5 font-mono font-semibold text-white">
                          {evalRes.signals.referencePrice}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Dev: {evalRes.signals.priceDeviationBps} bps
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 p-2">
                        <div className="text-[11px] text-slate-500">3. Spend Allowance</div>
                        <div className="mt-0.5 font-mono font-semibold text-white">
                          {evalRes.signals.remainingAllowance}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Ratio: {evalRes.signals.orderToAllowanceRatio}x
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-slate-800 pt-2">
                      <div className="text-[11px] font-semibold text-slate-400">
                        Deterministic Fail-Closed Enforcer Checks
                      </div>
                      {evalRes.enforcement.checks.map((c) => (
                        <div
                          key={c.name}
                          className="flex items-start justify-between gap-2 text-[11px]"
                        >
                          <span className={c.passed ? "text-emerald-400" : "text-rose-400"}>
                            {c.passed ? "✓" : "✕"} {c.name}
                          </span>
                          <span className="text-right text-slate-400">{c.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* Live Hedera HCS Audit Feed */}
      {data && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Immutable Hedera HCS Audit Log (Live Mirror Node)
              </h2>
              <p className="text-xs text-slate-400">
                Every AI decision, scheduled approval, swap execution, EAC revert proof,
                and isolated cancellation is anchored on Hedera Topic{" "}
                <span className="font-mono text-slate-200">{data.hcsTopicId}</span>.
              </p>
            </div>
            <a
              href={data.hashscanTopicUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-mono text-indigo-300 hover:border-indigo-500"
            >
              Open Full Topic on HashScan ↗
            </a>
          </div>

          <div className="mt-3 divide-y divide-slate-800/80">
            {data.hcsMessages.length === 0 ? (
              <div className="py-4 text-xs text-slate-500">
                No HCS messages indexed yet.
              </div>
            ) : (
              data.hcsMessages.map((msg) => (
                <div
                  key={msg.sequenceNumber}
                  className="flex flex-col gap-1 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                      #{msg.sequenceNumber}
                    </span>
                    <span className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                      {msg.parsed?.type ?? "HCS_EVENT"}
                    </span>
                    {msg.parsed?.ensSubname && (
                      <span className="font-mono text-slate-200">
                        {msg.parsed.ensSubname}
                      </span>
                    )}
                    <span className="text-slate-400">
                      {msg.parsed?.summary ?? msg.rawText.slice(0, 120)}
                    </span>
                  </div>
                  <a
                    href={msg.hashscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-mono text-[11px] text-slate-500 hover:text-indigo-300"
                  >
                    HashScan ↗
                  </a>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </main>
  );
}
