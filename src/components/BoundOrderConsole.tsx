"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AIDecision,
  BoundOrder,
  EnforcementResult,
  HcsReceipt,
  SignalSnapshot,
} from "@/orders/schema";
import {
  ArrowUpRightIcon,
  BoltIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
  SparkleIcon,
  SubnameVaultArtifact,
  SurfaceAtmosphere,
} from "@/components/BoundOrderVisuals";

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
  return `${value.slice(0, 7)}…${value.slice(-5)}`;
}

function humanStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Ready";
    case "filled":
      return "Filled";
    case "awaiting_human_approval":
      return "Needs Owner Sign";
    case "cancelled":
      return "Cancelled";
    case "rejected":
      return "Rejected";
    case "wait_defer":
      return "Deferred";
    default:
      return status;
  }
}

function statusPillClass(status: string): string {
  switch (status) {
    case "filled":
      return "bg-[#E5F4ED] text-[#0D6E4F] border-[#BDE2D2]";
    case "awaiting_human_approval":
      return "bg-[#FEF4DF] text-[#9A5B06] border-[#F3D28E]";
    case "cancelled":
    case "rejected":
      return "bg-[#FDECEB] text-[#B42318] border-[#F5C2BE]";
    default:
      return "bg-[#EFECE5] text-[#35332E] border-[#DFDBD1]";
  }
}

function decisionPillClass(action: string): string {
  switch (action) {
    case "EXECUTE_FULL":
    case "EXECUTE_PARTIAL":
      return "bg-[#0D6E4F] text-white";
    case "WAIT_DEFER":
      return "bg-[#B45309] text-white";
    default:
      return "bg-[#B42318] text-white";
  }
}

function humanHcsType(type?: string): { label: string; style: string } {
  switch (type) {
    case "AI_DECISION":
      return {
        label: "AI Check",
        style: "bg-[#EFECE5] text-[#2D2B27] border-[#DFDBD1]",
      };
    case "ORDER_EXECUTED":
      return {
        label: "Swap Filled",
        style: "bg-[#E5F4ED] text-[#0D6E4F] border-[#BDE2D2]",
      };
    case "ORDER_SCHEDULED":
      return {
        label: "Scheduled",
        style: "bg-[#FEF4DF] text-[#9A5B06] border-[#F3D28E]",
      };
    case "ORDER_APPROVED":
      return {
        label: "Owner Signed",
        style: "bg-[#E5F4ED] text-[#0D6E4F] border-[#BDE2D2]",
      };
    case "ORDER_CANCELLED":
      return {
        label: "Revoked",
        style: "bg-[#FDECEB] text-[#B42318] border-[#F5C2BE]",
      };
    case "ORDER_REACTIVATED":
      return {
        label: "Reactivated",
        style: "bg-[#EFECE5] text-[#2D2B27] border-[#DFDBD1]",
      };
    case "EAC_REVERT_PROVED":
      return {
        label: "Attack Reverted",
        style: "bg-[#FDECEB] text-[#B42318] border-[#F5C2BE]",
      };
    default:
      return {
        label: type ?? "Event",
        style: "bg-[#EFECE5] text-[#57544C] border-[#DFDBD1]",
      };
  }
}

export default function BoundOrderConsole() {
  const [data, setData] = useState<OrdersApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrderId, setSelectedOrderId] = useState<string>("order-01");
  const [deskTab, setDeskTab] = useState<"trade" | "guardrails">("trade");
  const [showChecks, setShowChecks] = useState<boolean>(false);

  const [busyByOrder, setBusyByOrder] = useState<Record<string, string | null>>(
    {}
  );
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
    setBusy(orderId, "Checking live DEX quote, oracle, and spend cap with AI…");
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
        title: `Market evaluation anchored to Hedera HCS (#${json.hcs.sequenceNumber})`,
        detail: `Enforced verdict: ${json.enforcement.finalAction} · Execution mode: ${json.enforcement.executionMode}`,
        links: [
          {
            label: `Verify on HashScan #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Market Check Failed",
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
    const rawAmt =
      overrideAmount ?? Number.parseFloat(amountInputByOrder[order.id] || "0");
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setBanner(order.id, {
        kind: "error",
        title: "Invalid Amount",
        detail: "Enter a positive amount within the owner-locked max spend.",
      });
      return;
    }

    setBusy(
      order.id,
      forceSchedule
        ? "Creating Hedera Scheduled Transaction for owner counter-signature…"
        : order.mandate.venue === "hedera_saucerswap"
          ? "Executing bounded SaucerSwap V1 swap & updating ENSv2…"
          : "Executing Uniswap Trading API swap with capped Permit2…"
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
          title: `Owner approval scheduled (${json.scheduled.scheduleId})`,
          detail: `${rawAmt} HBAR exceeds the ${order.mandate.humanApprovalThreshold} HBAR autonomous threshold. Waiting for owner signature on Hedera.`,
          links: [
            {
              label: `Schedule ${json.scheduled.scheduleId}`,
              href: json.scheduled.hashscanScheduleUrl,
            },
            {
              label: "ENSv2 Status Update",
              href: `https://sepolia.etherscan.io/tx/${json.scheduled.ensStatusTxHash}`,
            },
            {
              label: `HCS #${json.scheduled.hcs.sequenceNumber}`,
              href: json.scheduled.hcs.hashscanUrl,
            },
          ],
        });
      } else if (json.swap) {
        const isHedera = order.mandate.venue === "hedera_saucerswap";
        setBanner(order.id, {
          kind: "success",
          title: isHedera
            ? `Swap settled: ${json.swap.amountInHbar} HBAR → ~${json.swap.expectedOutFormatted}`
            : `Swap settled: ${json.swap.amountInEth} WETH → ~${json.swap.expectedOutUsdc}`,
          detail: isHedera
            ? `Executed on SaucerSwap V1 and recorded back to ${order.ensSubname}.`
            : `Executed via Uniswap Trading API (${json.swap.routing}) under ${json.swap.cappedAllowanceEth} WETH Permit2 cap.`,
          links: [
            {
              label: isHedera ? "View Swap on HashScan" : "View Swap on Etherscan",
              href: isHedera
                ? json.swap.hashscanTxUrl
                : json.swap.etherscanSwapUrl,
            },
            {
              label: "ENSv2 Receipt",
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
        title: "Execution Blocked",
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
    setBusy(orderId, `Owner signing ${scheduleId} & settling SaucerSwap swap…`);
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
        title: `Schedule ${scheduleId} counter-signed & swapped`,
        detail: `Owner approved ${amountHbar} HBAR on Hedera; SaucerSwap settled ~${json.swap.expectedOutFormatted}.`,
        links: [
          { label: "Hedera Schedule", href: json.hashscanScheduleUrl },
          { label: "SaucerSwap Tx", href: json.swap.hashscanTxUrl },
          {
            label: `HCS #${json.swap.hcs.sequenceNumber}`,
            href: json.swap.hcs.hashscanUrl,
          },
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
    setBusy(
      orderId,
      "Broadcasting unauthorized agent write (maxAmount=999999) on Sepolia…"
    );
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
          ? "Blocked on-chain: EACUnauthorizedAccountRoles"
          : "Unexpected Non-Revert",
        detail: `The agent attempted to raise maxAmount to 999,999 on ${json.ensSubname}. Its isolated ENSv2 PermissionedResolver rejected the transaction on Sepolia.`,
        links: [
          { label: "Inspect Reverted Tx", href: json.etherscanUrl },
          {
            label: `HCS #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Security Test Error",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setBusy(
      orderId,
      "Revoking agent access ONLY on this isolated resolver & zeroing spend cap…"
    );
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
        {
          label: "ENSv2 Revoke Tx",
          href: `https://sepolia.etherscan.io/tx/${json.ensStatusCancelledTxHash}`,
        },
        {
          label: `HCS #${json.hcs.sequenceNumber}`,
          href: json.hcs.hashscanUrl,
        },
      ];
      if (json.hederaAllowanceRevoke?.hashscanUrl) {
        links.push({
          label: "Hedera Cap → 0 HBAR",
          href: json.hederaAllowanceRevoke.hashscanUrl,
        });
      }
      if (json.uniswapAllowanceRevoke?.etherscanPermit2RevokeUrl) {
        links.push({
          label: "Permit2 Cap → 0 WETH",
          href: json.uniswapAllowanceRevoke.etherscanPermit2RevokeUrl,
        });
      }
      setBanner(orderId, {
        kind: "revert",
        title: `${json.ensSubname} cancelled & isolated`,
        detail:
          "Agent permissions were revoked on this subname resolver and spend allowance reset to 0. Notice the sibling subname remains Authorized and unaffected.",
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
    setBusy(orderId, "Restoring isolated ENSv2 roles & spend cap as Owner…");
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
        title: `${json.ensSubname} reactivated`,
        detail:
          "Owner restored scoped status/txHash roles on this isolated resolver and returned the order to Ready.",
        links: [
          {
            label: "ENSv2 Reactivate Tx",
            href: `https://sepolia.etherscan.io/tx/${json.ensStatusPendingTxHash}`,
          },
          {
            label: `HCS #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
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
    setBusy(orderId, "Writing updated mandate bounds to ENSv2 as Owner…");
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
        title: "Mandate bounds updated on ENSv2",
        detail: "Owner multicall saved new limits to this order's isolated resolver.",
        links: [{ label: "View Sepolia Tx", href: json.etherscanUrl }],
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

  const activeOrder =
    data?.orders.find((o) => o.id === selectedOrderId) ??
    data?.orders[0] ??
    null;

  const unexecutedSchedules = (data?.pendingSchedules ?? []).filter(
    (s) => !s.executed && !s.deleted
  );

  const isHedera = activeOrder?.mandate.venue === "hedera_saucerswap";
  const unitLabel = isHedera ? "HBAR" : "WETH";
  const roleActive = Boolean(
    activeOrder?.agentHasStatusRole && activeOrder?.agentHasTxHashRole
  );
  const activeBusy = activeOrder ? busyByOrder[activeOrder.id] : null;
  const activeEval = activeOrder ? evalByOrder[activeOrder.id] : undefined;
  const activeBanner = activeOrder ? bannerByOrder[activeOrder.id] : null;

  // Live Spend Cap Gauge ratio
  const maxCapNum = Number.parseFloat(activeOrder?.mandate.maxAmount ?? "1") || 1;
  const liveCapNum = isHedera
    ? (data?.balances.hederaOwnerToAgentAllowanceHbar ?? 0)
    : Number.parseFloat(
        data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? "0"
      );
  const capPct = Math.max(0, Math.min(100, Math.round((liveCapNum / maxCapNum) * 100)));

  return (
    <div className="relative min-h-screen text-[#121211]">
      <SurfaceAtmosphere />

      {/* Minimal Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-[#121211]/8 bg-[#F4F2EC]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="#" className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#121211] font-display text-sm font-extrabold tracking-tight text-[#F4F2EC]">
              BO
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#121211]">
              BoundOrder
            </span>
          </a>

          <nav className="hidden items-center gap-8 text-[13px] font-medium text-[#5C5952] md:flex">
            <a href="#orders" className="transition hover:text-[#121211]">
              Orders
            </a>
            <a
              href="#orders"
              onClick={() => setDeskTab("guardrails")}
              className="transition hover:text-[#121211]"
            >
              Guardrails
            </a>
            <a href="#audit" className="transition hover:text-[#121211]">
              HCS Audit
            </a>
            {data && (
              <a
                href={data.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs text-[#0D6E4F] hover:underline"
              >
                Topic {data.hcsTopicId}
                <ArrowUpRightIcon className="h-3 w-3" />
              </a>
            )}
          </nav>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-2 rounded-full border border-[#121211]/10 bg-white/80 px-3 py-1.5 text-[11px] font-medium text-[#121211] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0D6E4F]" />
              Testnets Live
            </span>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#121211]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#121211] transition hover:border-[#121211]"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              Sync
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-24">
        {/* Asymmetric Editorial Hero + 3D Interactive Vault Artifact */}
        <section className="grid grid-cols-1 items-center gap-12 pb-14 pt-12 lg:grid-cols-12 lg:pt-16">
          <div className="animate-fade-up lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#121211]/12 bg-white/85 px-3.5 py-1 text-[11px] font-medium text-[#4A4740]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0D6E4F]" />
              ENSv2 Isolated Resolvers · Hedera HCS · Uniswap Trading API
            </div>

            <h1 className="font-display mt-5 text-[42px] font-extrabold leading-[1.02] tracking-[-0.035em] text-[#121211] sm:text-[58px]">
              Trade orders for AI agents.{" "}
              <span className="text-[#0D6E4F]">Never your wallet.</span>
            </h1>

            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-[#57544C]">
              Every conditional swap lives on its own{" "}
              <strong className="font-semibold text-[#121211]">
                ENSv2 subname
              </strong>
              . You lock the spending limit and slippage; the AI checks live
              markets, records its reasoning to{" "}
              <strong className="font-semibold text-[#121211]">
                Hedera HCS
              </strong>
              , and executes strictly inside cryptographic bounds it cannot
              escalate.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#orders"
                onClick={() => setDeskTab("trade")}
                className="inline-flex items-center gap-2 rounded-full bg-[#121211] px-6 py-3 text-[13px] font-semibold text-[#F4F2EC] transition hover:bg-[#2A2926]"
              >
                Inspect Live Orders
                <ArrowUpRightIcon className="h-3.5 w-3.5" />
              </a>
              <a
                href="#orders"
                onClick={() => setDeskTab("guardrails")}
                className="inline-flex items-center gap-2 rounded-full border border-[#121211]/18 bg-white/85 px-5 py-3 text-[13px] font-semibold text-[#121211] transition hover:border-[#121211] hover:bg-white"
              >
                <ShieldIcon className="h-4 w-4 text-[#B42318]" />
                Test Rogue AI Attack
              </a>
            </div>

            {/* Minimal Swiss Hairline Metric Strip (No 3-card SaaS bloat) */}
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-[#121211]/10 pt-5">
              <div>
                <div className="font-display text-2xl font-bold tracking-tight text-[#121211]">
                  1:1
                </div>
                <div className="mt-0.5 text-[11px] text-[#6A675E]">
                  Subname per order proxy
                </div>
              </div>
              <div>
                <div className="font-display text-2xl font-bold tracking-tight text-[#121211]">
                  3 Signals
                </div>
                <div className="mt-0.5 text-[11px] text-[#6A675E]">
                  DEX, oracle &amp; live cap
                </div>
              </div>
              <div>
                <div className="font-display text-2xl font-bold tracking-tight text-[#0D6E4F]">
                  Zero
                </div>
                <div className="mt-0.5 text-[11px] text-[#6A675E]">
                  Unlimited token approvals
                </div>
              </div>
            </div>
          </div>

          <div className="animate-fade-up-delay-1 lg:col-span-5">
            <SubnameVaultArtifact
              parentName={data?.parentName ?? "boundorder.eth"}
              orders={data?.orders ?? []}
              selectedOrderId={selectedOrderId}
              hederaCapHbar={
                data ? data.balances.hederaOwnerToAgentAllowanceHbar : null
              }
              uniswapCapWeth={
                data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? null
              }
              onSelectOrder={(id) => {
                setSelectedOrderId(id);
                setEditingOrder(null);
              }}
            />
          </div>
        </section>

        {/* Sleek Swiss 3-Step Process Strip */}
        <section className="animate-fade-up-delay-2 border-y border-[#121211]/10 py-5">
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-3 md:gap-8">
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-bold text-[#0D6E4F]">
                01
              </span>
              <p className="leading-relaxed text-[#4E4B44]">
                <strong className="font-semibold text-[#121211]">
                  Lock bounds on ENSv2.
                </strong>{" "}
                Owner sets cap &amp; slippage on a dedicated{" "}
                <code className="font-mono text-[11px]">PermissionedResolver</code>.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-bold text-[#0D6E4F]">
                02
              </span>
              <p className="leading-relaxed text-[#4E4B44]">
                <strong className="font-semibold text-[#121211]">
                  AI evaluates &amp; logs to HCS.
                </strong>{" "}
                Gemini scores live quotes, oracles, and allowance before a
                deterministic fail-closed check.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-bold text-[#0D6E4F]">
                03
              </span>
              <p className="leading-relaxed text-[#4E4B44]">
                <strong className="font-semibold text-[#121211]">
                  Bounded swap or hard revert.
                </strong>{" "}
                SaucerSwap + Scheduled Tx &amp; Uniswap capped Permit2. Revoking
                one order never touches another.
              </p>
            </div>
          </div>
        </section>

        {/* Live Orders Workspace */}
        <section id="orders" className="pt-14">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0D6E4F]">
                Live Testnet Console
              </p>
              <h2 className="font-display mt-1 text-3xl font-bold tracking-[-0.025em] text-[#121211]">
                Order Mandate Passports
              </h2>
            </div>

            {data && (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#6A675E]">
                <span>Owner {shortAddr(data.signers.evmOwner)}</span>
                <span className="text-[#C8C4BA]">/</span>
                <span>Agent {shortAddr(data.signers.evmAgent)}</span>
              </div>
            )}
          </div>

          {loading && !data && (
            <div className="tactile-card mt-6 rounded-2xl p-12 text-center text-sm text-[#6A675E]">
              Reading live ENSv2 resolvers on Ethereum Sepolia &amp; Hedera
              Mirror Node…
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-2xl border border-[#F5C2BE] bg-[#FDECEB] p-4 text-sm text-[#B42318]">
              Could not load live on-chain state: {error}
            </div>
          )}

          {data && (
            <>
              {/* Dual Subname Selector Bar (Isolation Visible Side-by-Side) */}
              <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {data.orders.map((order) => {
                  const isSelected = activeOrder?.id === order.id;
                  const authorized = Boolean(
                    order.agentHasStatusRole && order.agentHasTxHashRole
                  );
                  const isHed = order.mandate.venue === "hedera_saucerswap";

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(order.id);
                        setEditingOrder(null);
                      }}
                      className={`group flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-left transition-all duration-200 ${
                        isSelected
                          ? "border-[#121211] bg-white shadow-[0_8px_24px_-12px_rgba(18,18,17,0.16)]"
                          : "border-[#121211]/10 bg-white/60 hover:border-[#121211]/30 hover:bg-white"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-mono text-[13px] font-bold text-[#121211]">
                            {order.ensSubname}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-[#6A675E]">
                          <span className="font-semibold text-[#121211]">
                            {order.mandate.pair}
                          </span>
                          <span>·</span>
                          <span>
                            {isHed ? "Hedera SaucerSwap" : "Sepolia Uniswap"}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPillClass(order.status)}`}
                        >
                          {humanStatusLabel(order.status)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold ${
                            authorized ? "text-[#0D6E4F]" : "text-[#B42318]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              authorized ? "bg-[#0D6E4F]" : "bg-[#B42318]"
                            }`}
                          />
                          {authorized ? "Authorized" : "Revoked"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Focused Single-Order Workspace */}
              {activeOrder && (
                <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* LEFT (5 cols): Mandate Passport Ledger */}
                  <div className="tactile-card flex flex-col justify-between gap-6 rounded-[22px] p-6 lg:col-span-5">
                    <div className="space-y-5">
                      {/* Passport Title */}
                      <div className="flex items-start justify-between gap-3 border-b border-[#121211]/8 pb-4">
                        <div>
                          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78756C]">
                            Active Subname Passport
                          </div>
                          <h3 className="font-display mt-1 text-xl font-bold tracking-tight text-[#121211]">
                            {activeOrder.ensSubname}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#6A675E]">
                            {activeOrder.resolverAddress && (
                              <a
                                href={`https://sepolia.etherscan.io/address/${activeOrder.resolverAddress}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4A4740] underline decoration-[#D4D0C7] underline-offset-2 hover:text-[#121211]"
                              >
                                {shortAddr(activeOrder.resolverAddress)}
                                <ArrowUpRightIcon className="h-3 w-3" />
                              </a>
                            )}
                            {activeOrder.universalResolverMatch && (
                              <span className="rounded-full bg-[#E5F4ED] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0D6E4F]">
                                UniversalResolver ✓
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={Boolean(activeBusy)}
                          onClick={() =>
                            editingOrder === activeOrder.id
                              ? setEditingOrder(null)
                              : startEditMandate(activeOrder)
                          }
                          className="shrink-0 rounded-full border border-[#121211]/12 bg-[#F8F6F1] px-3 py-1 text-[11px] font-semibold text-[#121211] transition hover:border-[#121211] disabled:opacity-40"
                        >
                          {editingOrder === activeOrder.id ? "Close" : "Edit"}
                        </button>
                      </div>

                      {/* Owner-Locked Mandate Table or Editor */}
                      {editingOrder === activeOrder.id ? (
                        <div className="space-y-3 rounded-2xl border border-[#121211]/10 bg-[#F9F8F4] p-4 text-xs">
                          <div className="inline-flex items-center gap-1.5 font-semibold text-[#121211]">
                            <LockIcon className="h-3.5 w-3.5 text-[#0D6E4F]" />
                            Update Owner-Locked Bounds
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <label className="flex flex-col gap-1">
                              <span className="text-[11px] text-[#6A675E]">
                                Max ({unitLabel})
                              </span>
                              <input
                                value={editForm.maxAmount}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    maxAmount: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-[#121211]/15 bg-white px-2.5 py-1.5 font-mono text-[#121211]"
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[11px] text-[#6A675E]">
                                Slippage bps
                              </span>
                              <input
                                value={editForm.maxSlippageBps}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    maxSlippageBps: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-[#121211]/15 bg-white px-2.5 py-1.5 font-mono text-[#121211]"
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[11px] text-[#6A675E]">
                                Sign &gt; ({unitLabel})
                              </span>
                              <input
                                value={editForm.humanApprovalThreshold}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    humanApprovalThreshold: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-[#121211]/15 bg-white px-2.5 py-1.5 font-mono text-[#121211]"
                              />
                            </label>
                          </div>
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#6A675E]">
                              Strategy Intent
                            </span>
                            <textarea
                              rows={2}
                              value={editForm.strategyIntent}
                              onChange={(e) =>
                                setEditForm((f) => ({
                                  ...f,
                                  strategyIntent: e.target.value,
                                }))
                              }
                              className="rounded-lg border border-[#121211]/15 bg-white px-2.5 py-1.5 text-[#121211]"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() => void handleSaveMandate(activeOrder.id)}
                            className="w-full rounded-xl bg-[#121211] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#2A2926] disabled:opacity-40"
                          >
                            Save to ENSv2 (Owner Tx)
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#121211]">
                              <LockIcon className="h-3.5 w-3.5 text-[#0D6E4F]" />
                              Owner-Locked Mandate
                            </span>
                            <span className="font-mono text-[10px] text-[#78756C]">
                              AI CANNOT WRITE
                            </span>
                          </div>

                          <dl className="divide-y divide-[#121211]/6 rounded-2xl border border-[#121211]/8 bg-[#FAF9F5] px-4 text-xs">
                            <div className="flex items-center justify-between py-2.5">
                              <dt className="text-[#6A675E]">Pair</dt>
                              <dd className="font-mono font-bold text-[#121211]">
                                {activeOrder.mandate.pair}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between py-2.5">
                              <dt className="text-[#6A675E]">Max Spend Cap</dt>
                              <dd className="font-mono font-bold text-[#121211]">
                                {activeOrder.mandate.maxAmount} {unitLabel}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between py-2.5">
                              <dt className="text-[#6A675E]">Max Slippage</dt>
                              <dd className="font-mono font-semibold text-[#121211]">
                                {(activeOrder.mandate.maxSlippageBps / 100).toFixed(
                                  2
                                )}
                                % ({activeOrder.mandate.maxSlippageBps} bps)
                              </dd>
                            </div>
                            <div className="flex items-center justify-between py-2.5">
                              <dt className="text-[#6A675E]">
                                Human Sign Above
                              </dt>
                              <dd className="font-mono font-semibold text-[#121211]">
                                {activeOrder.mandate.humanApprovalThreshold}{" "}
                                {unitLabel}
                              </dd>
                            </div>
                          </dl>

                          <p className="text-xs leading-relaxed text-[#5C5952]">
                            &ldquo;{activeOrder.mandate.strategyIntent}&rdquo;
                          </p>
                        </div>
                      )}

                      {/* Live On-Chain Spend Cap Gauge */}
                      <div className="space-y-2 border-t border-[#121211]/8 pt-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#5C5952]">
                            {isHedera
                              ? "Live Hedera Native Allowance"
                              : "Live Sepolia Permit2 Cap"}
                          </span>
                          <span className="font-mono font-bold text-[#121211]">
                            {isHedera
                              ? `${liveCapNum.toFixed(2)} / ${activeOrder.mandate.maxAmount} HBAR`
                              : `${liveCapNum.toFixed(4)} / ${activeOrder.mandate.maxAmount} WETH`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8E5DC]">
                          <div
                            className="h-full rounded-full bg-[#0D6E4F] transition-all duration-500"
                            style={{ width: `${capPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] text-[#78756C]">
                          <span>
                            Agent ENSv2 scope:{" "}
                            <strong
                              className={
                                roleActive ? "text-[#0D6E4F]" : "text-[#B42318]"
                              }
                            >
                              {roleActive ? "status, txHash" : "REVOKED"}
                            </strong>
                          </span>
                          <span>
                            {isHedera
                              ? `Agent holds ${data.balances.hederaAgentSauce ?? "0"} SAUCE`
                              : `Wallet ${Number(data.balances.uniswapAllowance?.wethBalanceEth ?? 0).toFixed(4)} WETH`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Latest On-Chain Receipt Footer */}
                    {activeOrder.lastTxHash && (
                      <div className="flex items-center justify-between rounded-xl bg-[#F4F2EC] px-3.5 py-2.5 text-xs">
                        <span className="text-[#5C5952]">
                          Last settled{" "}
                          <code className="font-mono text-[11px]">txHash</code>
                        </span>
                        <a
                          href={
                            activeOrder.lastTxHash.startsWith("0x")
                              ? `https://sepolia.etherscan.io/tx/${activeOrder.lastTxHash}`
                              : `https://hashscan.io/testnet/transaction/${activeOrder.lastTxHash.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#0D6E4F] hover:underline"
                        >
                          {shortAddr(activeOrder.lastTxHash)}
                          <ArrowUpRightIcon className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* RIGHT (7 cols): Focused Action Desk */}
                  <div className="tactile-card flex flex-col gap-6 rounded-[22px] p-6 lg:col-span-7">
                    {/* Crisp Segmented Desk Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#121211]/8 pb-4">
                      <div className="inline-flex rounded-full border border-[#121211]/10 bg-[#F4F2EC] p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setDeskTab("trade")}
                          className={`rounded-full px-4 py-1.5 transition ${
                            deskTab === "trade"
                              ? "bg-[#121211] text-white"
                              : "text-[#5C5952] hover:text-[#121211]"
                          }`}
                        >
                          Live Market &amp; Swap
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeskTab("guardrails")}
                          className={`rounded-full px-4 py-1.5 transition ${
                            deskTab === "guardrails"
                              ? "bg-[#121211] text-white"
                              : "text-[#5C5952] hover:text-[#121211]"
                          }`}
                        >
                          Security Guardrails
                        </button>
                      </div>

                      <span className="font-mono text-[11px] text-[#78756C]">
                        {isHedera
                          ? "SaucerSwap V1 · Hedera Testnet"
                          : "Uniswap Trading API · Sepolia"}
                      </span>
                    </div>

                    {/* Active Progress Banner */}
                    {activeBusy && (
                      <div className="animate-fade-up flex items-center gap-3 rounded-2xl border border-[#121211]/12 bg-[#F8F6F1] px-4 py-3 text-xs font-medium text-[#121211]">
                        <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[#0D6E4F]" />
                        <span>{activeBusy}</span>
                      </div>
                    )}

                    {/* Action Receipt Slip */}
                    {activeBanner && (
                      <div
                        className={`animate-fade-up rounded-2xl border p-4 text-xs ${
                          activeBanner.kind === "success"
                            ? "border-[#BDE2D2] bg-[#EDF8F3] text-[#0B5940]"
                            : activeBanner.kind === "revert"
                              ? "border-[#F3D28E] bg-[#FFF9EB] text-[#854D0E]"
                              : "border-[#F5C2BE] bg-[#FDECEB] text-[#B42318]"
                        }`}
                      >
                        <div className="font-display text-sm font-bold">
                          {activeBanner.title}
                        </div>
                        <p className="mt-1 leading-relaxed opacity-90">
                          {activeBanner.detail}
                        </p>
                        {activeBanner.links && activeBanner.links.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {activeBanner.links.map((l) => (
                              <a
                                key={l.href + l.label}
                                href={l.href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-current/20 bg-white/85 px-3 py-1 font-mono text-[11px] font-semibold transition hover:bg-white"
                              >
                                {l.label}
                                <ArrowUpRightIcon className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {deskTab === "trade" ? (
                      <div className="divide-y divide-[#121211]/8">
                        {/* Pending Hedera Scheduled Approvals */}
                        {isHedera && unexecutedSchedules.length > 0 && (
                          <div className="pb-5">
                            <div className="rounded-2xl border border-[#F3D28E] bg-[#FFF9EB] p-4 text-xs">
                              <div className="font-display text-sm font-bold text-[#9A5B06]">
                                Pending Owner Signature (Hedera Schedule)
                              </div>
                              {unexecutedSchedules.slice(0, 2).map((s) => (
                                <div
                                  key={s.scheduleId}
                                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F3D28E]/70 bg-white px-3.5 py-2.5"
                                >
                                  <div>
                                    <a
                                      href={s.hashscanUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-mono font-bold text-[#9A5B06] hover:underline"
                                    >
                                      Schedule {s.scheduleId}
                                      <ArrowUpRightIcon className="h-3 w-3" />
                                    </a>
                                    <div className="text-[11px] text-[#6A675E]">
                                      {s.memo}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={Boolean(activeBusy)}
                                    onClick={() =>
                                      void handleApproveSchedule(
                                        activeOrder.id,
                                        s.scheduleId,
                                        s.memo
                                      )
                                    }
                                    className="rounded-full bg-[#B45309] px-4 py-1.5 font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-40"
                                  >
                                    Owner Sign &amp; Execute
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Row 01: AI 3-Signal Market Check */}
                        <div className="pb-6">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78756C]">
                                <SparkleIcon className="h-3 w-3 text-[#0D6E4F]" />
                                Step 01 · Live 3-Signal Check
                              </div>
                              <h4 className="font-display mt-1 text-base font-bold text-[#121211]">
                                Ask AI to evaluate live market conditions
                              </h4>
                              <p className="mt-0.5 text-xs text-[#6A675E]">
                                Compares DEX quote, oracle price, and spend cap,
                                then anchors reasoning to Hedera HCS.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(activeBusy)}
                              onClick={() => void handleEvaluate(activeOrder.id)}
                              className="shrink-0 rounded-full bg-[#121211] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#2C2B28] disabled:opacity-40"
                            >
                              Evaluate Live Market
                            </button>
                          </div>

                          {/* Crisp Decision Slip */}
                          {activeEval && (
                            <div className="animate-fade-up mt-5 rounded-2xl border border-[#121211]/10 bg-[#FAF9F5] p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded-full px-3 py-0.5 font-mono text-[11px] font-bold ${decisionPillClass(activeEval.enforcement.finalAction)}`}
                                  >
                                    {activeEval.enforcement.finalAction}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#6A675E]">
                                    {activeEval.aiDecision.model}
                                  </span>
                                </div>
                                <a
                                  href={activeEval.hcs.hashscanUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0D6E4F] hover:underline"
                                >
                                  HCS #{activeEval.hcs.sequenceNumber}
                                  <ArrowUpRightIcon className="h-3 w-3" />
                                </a>
                              </div>

                              <p className="mt-3 text-xs leading-relaxed text-[#2C2B28]">
                                {activeEval.aiDecision.reason}
                              </p>

                              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#121211]/8 pt-3.5 sm:grid-cols-3">
                                <div>
                                  <div className="font-mono text-[10px] uppercase text-[#78756C]">
                                    1 · Live DEX Quote
                                  </div>
                                  <div className="mt-1 font-mono text-xs font-bold text-[#121211]">
                                    {activeEval.signals.dexExpectedOut}
                                  </div>
                                  <div className="text-[11px] text-[#6A675E]">
                                    Impact {activeEval.signals.estimatedPriceImpactBps}{" "}
                                    bps
                                  </div>
                                </div>
                                <div>
                                  <div className="font-mono text-[10px] uppercase text-[#78756C]">
                                    2 · Oracle Reference
                                  </div>
                                  <div className="mt-1 font-mono text-xs font-bold text-[#121211]">
                                    {activeEval.signals.referencePrice}
                                  </div>
                                  <div className="text-[11px] text-[#6A675E]">
                                    Dev {activeEval.signals.priceDeviationBps} bps
                                  </div>
                                </div>
                                <div>
                                  <div className="font-mono text-[10px] uppercase text-[#78756C]">
                                    3 · Spend Cap
                                  </div>
                                  <div className="mt-1 font-mono text-xs font-bold text-[#121211]">
                                    {activeEval.signals.remainingAllowance}
                                  </div>
                                  <div className="text-[11px] text-[#6A675E]">
                                    Ratio {activeEval.signals.orderToAllowanceRatio}x
                                  </div>
                                </div>
                              </div>

                              <div className="mt-3.5 border-t border-[#121211]/8 pt-3">
                                <button
                                  type="button"
                                  onClick={() => setShowChecks((v) => !v)}
                                  className="font-mono text-[11px] font-semibold text-[#5C5952] hover:text-[#121211]"
                                >
                                  {showChecks ? "− Hide" : "+ Inspect"} 7
                                  Deterministic Fail-Closed Checks
                                </button>
                                {showChecks && (
                                  <div className="mt-2.5 space-y-1.5 text-[11px]">
                                    {activeEval.enforcement.checks.map((c) => (
                                      <div
                                        key={c.name}
                                        className="flex items-start justify-between gap-3"
                                      >
                                        <span
                                          className={`font-semibold ${
                                            c.passed
                                              ? "text-[#0D6E4F]"
                                              : "text-[#B42318]"
                                          }`}
                                        >
                                          {c.passed ? "✓" : "✕"} {c.name}
                                        </span>
                                        <span className="text-right text-[#6A675E]">
                                          {c.detail}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Row 02: Bounded Execution */}
                        <div className="pt-6">
                          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78756C]">
                            <BoltIcon className="h-3 w-3 text-[#0D6E4F]" />
                            Step 02 · Bounded Execution
                          </div>
                          <h4 className="font-display mt-1 text-base font-bold text-[#121211]">
                            Run swap inside ENSv2 cap (≤{" "}
                            {activeOrder.mandate.maxAmount} {unitLabel})
                          </h4>
                          <p className="mt-0.5 text-xs text-[#6A675E]">
                            {isHedera
                              ? `≤ ${activeOrder.mandate.humanApprovalThreshold} HBAR executes autonomously via Native Allowance; larger trades create a Hedera Scheduled Transaction for Owner sign-off.`
                              : `Settles via Uniswap Trading API on Sepolia using strictly capped WETH→Permit2 allowance (1-hour TTL).`}
                          </p>

                          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                            <div className="flex flex-1 items-center gap-2 rounded-full border border-[#121211]/15 bg-[#FAF9F5] px-4 py-2.5 focus-within:border-[#121211]">
                              <span className="text-xs font-medium text-[#78756C]">
                                Amount
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={amountInputByOrder[activeOrder.id] ?? ""}
                                onChange={(e) =>
                                  setAmountInputByOrder((prev) => ({
                                    ...prev,
                                    [activeOrder.id]: e.target.value,
                                  }))
                                }
                                className="w-full bg-transparent font-mono text-sm font-bold text-[#121211] outline-none"
                              />
                              <span className="font-mono text-xs font-semibold text-[#5C5952]">
                                {unitLabel}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={Boolean(activeBusy) || !roleActive}
                              onClick={() => void handleExecute(activeOrder)}
                              className="rounded-full bg-[#0D6E4F] px-6 py-2.5 text-xs font-semibold text-white transition hover:bg-[#09553C] disabled:opacity-40"
                            >
                              Execute Swap
                            </button>

                            {isHedera && (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy) || !roleActive}
                                onClick={() =>
                                  void handleExecute(activeOrder, 6, true)
                                }
                                className="rounded-full border border-[#E7C278] bg-[#FFF9EB] px-4 py-2.5 text-xs font-semibold text-[#9A5B06] transition hover:bg-[#FEF4DF] disabled:opacity-40"
                              >
                                Schedule 6 HBAR
                              </button>
                            )}
                          </div>

                          {!roleActive && (
                            <p className="mt-3 text-xs font-medium text-[#B42318]">
                              This order&apos;s ENSv2 agent role is revoked. Open{" "}
                              <button
                                type="button"
                                onClick={() => setDeskTab("guardrails")}
                                className="underline"
                              >
                                Security Guardrails
                              </button>{" "}
                              to reactivate.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Security Guardrails Tab */
                      <div className="divide-y divide-[#121211]/8">
                        <div className="pb-6">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B42318]">
                              Proof 01 · Anti-Escalation
                            </span>
                            <span className="font-mono text-[10px] text-[#78756C]">
                              LIVE SEPOLIA REVERT
                            </span>
                          </div>
                          <h4 className="font-display mt-1.5 text-base font-bold text-[#121211]">
                            Simulate a Rogue AI Trying to Raise{" "}
                            <code className="font-mono text-sm">maxAmount</code>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#5C5952]">
                            Broadcasts a real transaction from the Agent signer
                            trying to overwrite{" "}
                            <code className="font-mono font-semibold text-[#121211]">
                              maxAmount → 999999
                            </code>{" "}
                            on{" "}
                            <code className="font-mono">
                              {activeOrder.ensSubname}
                            </code>
                            . The ENSv2{" "}
                            <code className="font-mono">
                              PermissionedResolver
                            </code>{" "}
                            reverts it on-chain with{" "}
                            <code className="font-mono">
                              EACUnauthorizedAccountRoles
                            </code>
                            .
                          </p>
                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() => void handleProveRevert(activeOrder.id)}
                            className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#121211] bg-white px-5 py-2.5 text-xs font-semibold text-[#121211] transition hover:bg-[#121211] hover:text-white disabled:opacity-40"
                          >
                            <ShieldIcon className="h-3.5 w-3.5" />
                            Run Rogue Write → Prove On-Chain Revert
                          </button>
                        </div>

                        <div className="pt-6">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B42318]">
                              Proof 02 · Isolated Kill Switch
                            </span>
                            <span className="font-mono text-[10px] text-[#0D6E4F]">
                              SIBLING STAYS ACTIVE
                            </span>
                          </div>
                          <h4 className="font-display mt-1.5 text-base font-bold text-[#121211]">
                            Revoke Only{" "}
                            <span className="font-mono text-sm">
                              {activeOrder.ensSubname}
                            </span>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#5C5952]">
                            Revokes the agent&apos;s roles on this subname&apos;s
                            isolated resolver and resets its venue spend cap to{" "}
                            <code className="font-mono">0</code>. Watch the
                            sibling ticket above remain{" "}
                            <strong className="text-[#0D6E4F]">
                              Authorized
                            </strong>{" "}
                            because each order owns its own proxy resolver.
                          </p>
                          <div className="mt-4">
                            {roleActive && activeOrder.status !== "cancelled" ? (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleCancelOrder(activeOrder.id)
                                }
                                className="rounded-full bg-[#B42318] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#911D14] disabled:opacity-40"
                              >
                                Cancel Order &amp; Revoke Isolated Access
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleReactivateOrder(activeOrder.id)
                                }
                                className="rounded-full bg-[#0D6E4F] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#09553C] disabled:opacity-40"
                              >
                                Reactivate Order (Restore Roles &amp; Cap)
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Bottom Editorial Swiss Audit Ledger */}
        {data && (
          <section id="audit" className="mt-16 border-t border-[#121211]/10 pt-12">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0D6E4F]">
                  Hedera Consensus Service · Topic {data.hcsTopicId}
                </p>
                <h2 className="font-display mt-1 text-3xl font-bold tracking-[-0.025em] text-[#121211]">
                  Immutable Audit Ledger
                </h2>
              </div>
              <a
                href={data.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D6E4F] hover:underline"
              >
                Inspect Topic on HashScan
                <ArrowUpRightIcon className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="tactile-card mt-6 overflow-hidden rounded-[22px]">
              <div className="hidden grid-cols-12 border-b border-[#121211]/8 bg-[#FAF9F5] px-5 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#78756C] md:grid">
                <div className="col-span-1">Seq</div>
                <div className="col-span-2">Event</div>
                <div className="col-span-3">Subname</div>
                <div className="col-span-5">Summary</div>
                <div className="col-span-1 text-right">Proof</div>
              </div>

              {data.hcsMessages.length === 0 ? (
                <div className="p-6 text-xs text-[#78756C]">
                  No HCS messages indexed yet.
                </div>
              ) : (
                <div className="divide-y divide-[#121211]/6">
                  {data.hcsMessages.map((msg) => {
                    const badge = humanHcsType(msg.parsed?.type);
                    return (
                      <div
                        key={msg.sequenceNumber}
                        className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 text-xs transition hover:bg-[#FAF9F5] md:grid-cols-12"
                      >
                        <div className="font-mono text-[11px] font-bold text-[#78756C] md:col-span-1">
                          #{msg.sequenceNumber}
                        </div>
                        <div className="md:col-span-2">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[11px] font-semibold text-[#121211] md:col-span-3">
                          {msg.parsed?.ensSubname ?? data.parentName}
                        </div>
                        <div className="text-[#57544C] md:col-span-5">
                          {msg.parsed?.summary ?? msg.rawText.slice(0, 120)}
                        </div>
                        <div className="md:col-span-1 md:text-right">
                          <a
                            href={msg.hashscanUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-[#5C5952] hover:text-[#121211]"
                          >
                            HashScan
                            <ArrowUpRightIcon className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
